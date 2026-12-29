package store

import (
	"fmt"
	"strings"
	"unicode"
	"unicode/utf8"

	"golang.org/x/text/unicode/norm"
)

type searchClue struct {
	equivalent string
	expanded   string
	anchor     string
	readings   []string
}

func clueKey(word string) string {
	return strings.Map(func(r rune) rune {
		if unicode.Is(unicode.Mn, r) {
			return -1
		}
		if r == 'ς' {
			return 'σ'
		}
		return unicode.ToLower(r)
	}, norm.NFD.String(word))
}

func distinctClues(terms []searchTerm, equivalent, expanded []string) []searchClue {
	seen := make(map[string]bool)
	clues := make([]searchClue, 0, len(terms))
	for i, term := range terms {
		key := clueKey(term.prefixes[0])
		if !seen[key] {
			seen[key] = true
			clue := searchClue{equivalent: equivalent[i], expanded: expanded[i]}
			if utf8.RuneCountInString(key) >= 4 && strings.ContainsFunc(key, unicode.IsLetter) {
				clue.anchor = key
				for _, prefix := range term.prefixes {
					clue.readings = append(clue.readings, clueKey(prefix))
				}
				for _, spelling := range term.spellings {
					clue.readings = append(clue.readings, clueKey(spelling))
				}
			}
			clues = append(clues, clue)
		}
	}
	for i, c := range clues {
		for _, other := range clues {
			if len(other.anchor) > len(c.anchor) && strings.HasPrefix(other.anchor, c.anchor) {
				clues[i].anchor = ""
				break
			}
		}
	}
	return clues
}

func overlappingAnchors(clues []searchClue) bool {
	var previous []string
	for _, c := range clues {
		if c.anchor == "" {
			continue
		}
		for _, a := range c.readings {
			for _, b := range previous {
				if strings.HasPrefix(a, b) || strings.HasPrefix(b, a) {
					return true
				}
			}
		}
		previous = append(previous, c.readings...)
	}
	return false
}

func (q songQuery) candidates(a *args, full string) (cte, predicate string) {
	predicate = "s.search_vector @@ " + full
	if len(q.clues) < 2 {
		return "", predicate
	}
	var strong int
	equiv := make([]string, len(q.clues))
	expanded := make([]string, len(q.clues))
	anchors := make([]string, len(q.clues))
	for i, c := range q.clues {
		equiv[i], expanded[i], anchors[i] = c.equivalent, c.expanded, c.anchor
		if c.anchor != "" {
			strong++
		}
	}
	cte = fmt.Sprintf(`clues AS MATERIALIZED (
		SELECT equivalent, expanded, '(' || expanded::text || ')' AS fragment,
		       app_search_sound(nullif(anchor, '')) AS sound,
		       CASE WHEN anchor <> '' AND %s THEN
		         1 + ln(((SELECT total FROM catalog_song_count) + 1.0) / (1 + (
		           SELECT count(*) FROM songs d WHERE d.search_vector @@ equivalent
		         )))
		       WHEN anchor <> '' THEN 1.0 ELSE 0.25 END::float8 AS weight
		FROM (
		  SELECT to_tsquery('public.app_simple', e) AS equivalent,
		         to_tsquery('public.app_simple', x) AS expanded, anchor
		  FROM unnest(%s::text[], %s::text[], %s::text[]) t(e,x,anchor)
		) parsed
	),`, a.next(strong >= 2), a.next(equiv), a.next(expanded), a.next(anchors))
	if len(q.clues) < 3 || strong < 2 {
		return cte, predicate
	}

	allowed := max(1, len(q.clues)/4)
	predicate = fmt.Sprintf(`(%s OR (
		s.search_vector @@ (
		  SELECT string_agg(fragment, ' | ')::tsquery
		  FROM (SELECT fragment FROM clues WHERE sound IS NOT NULL
		        ORDER BY weight DESC, expanded LIMIT %d) rare
		)
		AND (SELECT count(*) >= %d
		            AND count(DISTINCT sound) FILTER (WHERE s.search_vector @@ equivalent) >= 2
		     FROM clues WHERE s.search_vector @@ expanded)
		AND (NOT %s OR EXISTS (
		  SELECT FROM unnest(tsvector_to_array(s.search_vector)) AS words(word)
		  WHERE array_to_tsvector(ARRAY[word]) @@ (
		    SELECT string_agg('(' || equivalent::text || ')', ' | ')::tsquery
		    FROM clues WHERE sound IS NOT NULL
		  )
		  OFFSET 1
		))
	))`, predicate, allowed+1, len(q.clues)-allowed, a.next(overlappingAnchors(q.clues)))
	return cte, predicate
}

func clueScore(wholeSongProximity, phrase string) string {
	return `(
	SELECT CASE WHEN count(DISTINCT field) >= 2 THEN
	          3 * bool_or(field = 'performer')::int +
	          2 * bool_or(field = 'title')::int +
	              bool_or(field = 'writer')::int +
	              bool_or(field = 'lyric')::int +
	              coalesce(sum(weight) FILTER (WHERE field IN ('title','performer','writer')), 0) / sum(weight)
	        ELSE 0 END
	        + CASE WHEN bool_or(field = 'lyric') AND count(*) FILTER (WHERE in_lyrics) >= 2 THEN
	            coalesce((` + lyricRankingSQL(phrase) + `
	                SELECT strength + CASE WHEN ordered THEN n * least(n - 1, 4) ELSE 0 END
	                FROM best WHERE n >= 2), 0) / count(*)
	          ELSE ` + wholeSongProximity + ` END
	        - 0.5 * count(*) FILTER (WHERE field IS NULL)
	        - 4.0 * coalesce(sum(weight) FILTER (WHERE field IS NULL), 0) / sum(weight)
	FROM (
	  SELECT weight, ts_filter(s.search_vector, '{D}') @@ c.expanded AS in_lyrics, CASE
	    WHEN NOT (s.search_vector @@ c.expanded) THEN NULL
	    WHEN ts_filter(s.search_vector, '{A}') @@ c.expanded THEN 'title'
	    WHEN ts_filter(s.search_vector, '{B}') @@ c.expanded THEN
	      CASE
	        WHEN setweight(to_tsvector('public.app_simple', app_norm(s.alt_title)), 'B') @@ c.expanded THEN 'title'
	        WHEN EXISTS (
	          SELECT FROM recordings r
	          JOIN recording_credits rc ON rc.recording_id = r.id
	          JOIN people p ON p.id = rc.person_id
	          WHERE r.song_id = s.id
	            AND setweight(to_tsvector('public.app_simple', p.normalized_name), 'B') @@ c.expanded
	        ) THEN 'performer'
	        ELSE 'writer'
	      END
	    WHEN ts_filter(s.search_vector, '{D}') @@ c.expanded THEN 'lyric'
	    ELSE 'genre'
	  END AS field
	  FROM clues c OFFSET 0
	) evidence
)`
}
