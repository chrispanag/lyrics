package store

import (
	"fmt"
	"strings"
	"unicode"
	"unicode/utf8"

	"golang.org/x/text/unicode/norm"
)

type searchClue struct {
	equivalent string   // prefix, Greeklish or keyboard reading
	expanded   string   // also admits the bounded spelling corrections
	anchor     string   // substantial word, empty for short or numeric clues
	readings   []string // possible matches without a typo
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

// Repetition still participates in the original phrase rank, but it can't
// supply two independent clues for dropping another word.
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
	// A single occurrence of "winter" also matches "wint". Only the
	// more specific clue may count toward the two required anchors.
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

// Most searches have disjoint readings. Only inspect individual song lexemes
// when two anchors might refer to the same word (e.g. θαλασσα and ualassa).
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

// Calculate inverse document frequency once per clue, over the whole catalog.
// Each count uses the existing vector index and includes alternate spellings,
// without counting repeated occurrences or depending on stale vocabulary rows.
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
	// Read the singleton count as a scalar. Without statistics, a cross
	// join can inflate the estimated clue count enough to trigger JIT.
	// With two substantial clues, rarity can still distinguish which one
	// appeared in the title, even though neither may be dropped.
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

	// With k omissions a match must contain one of the k+1 rarest strong
	// terms. Probe those first, then verify coverage instead of enumerating
	// all subsets. Two substantial clues must survive without typo guesses.
	// Distinct inputs can still hit the same word through a keyboard reading
	// or Greeklish prefix. Require a second matching lexeme in the song.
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

// Assign each word to its strongest field. A title repeated in a chorus
// isn't independent evidence. B combines alternate titles and credits, so
// look up performers only for B hits, across all recordings of this song.
// The field bonuses can lift a strong partial over scattered lyric hits.
// Weight the share of the query explained by metadata and penalize each
// omission, with a larger penalty for missing a rare word.
// Keep the original proximity for matches explained by metadata. When
// lyrics are needed, count title words in the remembered line too. Use
// the same divisor for every candidate so repeating a title in a different
// verse cannot dilute the best passage. Proximity stays below 1. A complete
// phrase adds one point per distinct clue after the first, capped at four
// so a common two-word phrase gets less weight than a remembered line.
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
