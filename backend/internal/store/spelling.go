package store

import (
	"context"
	"fmt"
	"slices"
	"strings"
	"unicode"

	"golang.org/x/text/unicode/norm"
)

// Search Greeklish from the first keystroke. A limit on matching dictionary
// words can hide a whole title until the user types more letters. Instead,
// collapse words sharing a Greek prefix into one :* query. Extend a prefix
// until it represents the sound typed (e.g. "d" can start δ or ντ).
// Keep the separate spelling corrections bounded.
const spellingSQL = `
	WITH input AS MATERIALIZED (
		SELECT ord, app_norm(term) AS term, app_search_sound(spelling || extra) AS k, ending
		FROM unnest($1::text[]) WITH ORDINALITY AS t(term, ord)
		-- Also try visual Greeklish (x for χ, h for η, w for ω).
		-- The primary reading keeps x for ξ in e.g. Alexiou.
		CROSS JOIN LATERAL (
			SELECT term AS spelling
			UNION ALL SELECT translate(replace(lower(term), 'th', 'θ'), 'xhw', 'χηω')
			WHERE replace(lower(term), 'th', '') ~ '[xhw]'
		) spellings
		-- A final letter can be half of a digraph that changes the sound
		-- key. Probe the completed key too, only for Greek prefixes. Require
		-- the corresponding spelling so e.g. "n" sees ντ but not δ.
		CROSS JOIN LATERAL (
			SELECT '' AS extra, NULL::text AS ending
			UNION ALL
			SELECT extra, ending FROM (VALUES
				('a','i','αι'), ('e','i','ει'), ('o','i','οι'),
				('g','g','γγ'), ('c','h','χ'), ('k','s','ξ'),
				('n','t','ντ'), ('m','p','μπ')
			) pairs(initial, extra, ending)
			WHERE right(lower(spelling), 1) = initial
			  AND (initial NOT IN ('n','m') OR length(term) = 1)
		) continuation
		WHERE length(term) BETWEEN 1 AND 32
	)
	SELECT ord, k, word, sound, is_prefix,
	       term COLLATE "C" ~ '^[a-z]+$' AND word COLLATE "C" ~ '^[a-z]+$'
	FROM input CROSS JOIN LATERAL (
		(WITH RECURSIVE greek AS MATERIALIZED (
		   SELECT word FROM search_words
		   WHERE term COLLATE "C" ~ '^[a-z]+$' AND word COLLATE "C" ~ '^[α-ω]+$'
		     AND sound >= k AND sound < k || '{'
		 ), prefixes(prefix) AS (
		   -- One Greek letter can represent two sound characters (θ, ψ).
		   -- Start at the shortest possible length to find the boundary.
		   SELECT DISTINCT left(word, (length(k) + 1) / 2) FROM greek
		   UNION
		   SELECT left(g.word, length(p.prefix) + 1)
		   FROM prefixes p JOIN greek g ON starts_with(g.word, p.prefix)
		   WHERE NOT starts_with(app_search_sound(p.prefix), k)
		 )
		 SELECT prefix AS word, k AS sound, true AS is_prefix FROM prefixes
		 WHERE starts_with(app_search_sound(prefix), k)
		   AND (ending IS NULL OR right(prefix, length(ending)) = ending))
		UNION ALL
		(SELECT word, sound, false FROM search_words
		 WHERE ending IS NULL AND length(k) >= 2 AND sound >= k AND sound < k || '{'
		   AND NOT (term COLLATE "C" ~ '^[a-z]+$' AND word COLLATE "C" ~ '^[α-ω]+$')
		   AND (length(k) >= 3 OR sound = k)
		   AND NOT starts_with(word, term)
		 ORDER BY sound, word LIMIT 16)
		UNION ALL
		(SELECT word, sound, false FROM search_words
		 WHERE ending IS NULL AND (length(k) >= 4 OR ($2 AND length(k) = 3 AND length(word) >= 4))
		   AND app_search_deletions(sound) && app_search_deletions(k)
		   AND NOT starts_with(sound, k) AND NOT starts_with(word, term)
		 ORDER BY similarity(word, term) DESC, word LIMIT 16)
	) alternatives
	WHERE k COLLATE "C" ~ '^[a-z]{1,32}$'`

// oneEdit verifies the candidates that share a deletion. A shared key alone
// also admits moving a letter arbitrarily far. Sound keys are ASCII.
func oneEdit(a, b string) bool {
	if len(a) < len(b) {
		a, b = b, a
	}
	if len(a)-len(b) > 1 {
		return false
	}
	for i := range len(b) {
		if a[i] == b[i] {
			continue
		}
		if len(a) != len(b) {
			return a[i+1:] == b[i:]
		}
		return a[i+1:] == b[i+1:] ||
			(i+1 < len(b) && a[i] == b[i+1] && a[i+1] == b[i] && a[i+2:] == b[i+2:])
	}
	return len(a) != len(b)
}

// A Greek keyboard left on English: "ualassa" is "θαλασσα". Short English
// words have too many accidental matches to try this on every keystroke.
func greekKeyboard(term string) string {
	if len(term) < 4 || len(term) > 32 {
		return ""
	}
	layout := []rune("αβψδεφγηιξκλμνοπ;ρστθωςχυζ")
	var b strings.Builder
	for _, r := range strings.ToLower(term) {
		if r < 'a' || r > 'z' || r == 'q' {
			return ""
		}
		b.WriteRune(layout[r-'a'])
	}
	return b.String()
}

type searchTerm struct {
	prefixes  []string // original and keyboard readings
	spellings []string // equivalent words from the vocabulary
	typos     []string // whole words only, with optional weight restrictions
}

func anyForm(forms []string) string {
	if len(forms) == 1 {
		return forms[0]
	}
	return "(" + strings.Join(forms, " | ") + ")"
}

type songQuery struct {
	raw         string
	literal     string
	equivalent  string
	phrase      string
	match       string
	greekPrefix string
	clues       []searchClue
}

// Expand a term at a time: an artist, title fragment and lyric can match
// different fields, in any order. Keep the unexpanded query for scoring.
func (s *Store) songQuery(ctx context.Context, raw string) (songQuery, error) {
	raw = norm.NFC.String(raw)
	literal := BuildTSQuery(raw)
	q := songQuery{raw: strings.Join(strings.Fields(raw), " "), literal: literal, equivalent: literal, match: literal}
	words := strings.FieldsFunc(raw, func(r rune) bool {
		return !unicode.IsLetter(r) && !unicode.IsDigit(r)
	})
	// Bound expansion on the public search route. Pasted verses retain the
	// original full-text query.
	if len(words) == 0 || len(words) > 12 || literal == "" {
		return q, nil
	}
	terms := make([]searchTerm, len(words))
	for i, word := range words {
		terms[i].prefixes = []string{word}
		if greek := greekKeyboard(word); greek != "" {
			terms[i].prefixes = append(terms[i].prefixes, greek)
		}
	}

	rows, err := s.pool.Query(ctx, spellingSQL, words, len(words) > 1)
	if err != nil {
		return q, fmt.Errorf("search spellings: %w", err)
	}
	defer rows.Close()
	var greekPrefixes []string
	for rows.Next() {
		var ord int
		var key, word, sound string
		var prefix, bothLatin bool
		if err := rows.Scan(&ord, &key, &word, &sound, &prefix, &bothLatin); err != nil {
			return q, fmt.Errorf("scan spelling: %w", err)
		}
		term := &terms[ord-1]
		if prefix {
			if !slices.Contains(term.prefixes, word) {
				term.prefixes = append(term.prefixes, word)
			}
			if len(terms) == 1 {
				greekPrefixes = append(greekPrefixes, BuildTSQuery(word))
			}
			continue
		}
		// Folding double letters helps with Greeklish, but English words
		// such as "god" and "good" must still obey the limits on typos.
		phonetic := strings.HasPrefix(sound, key)
		switch {
		case phonetic && !bothLatin:
			term.spellings = append(term.spellings, word)
		case len(term.typos) < 6 && (phonetic || oneEdit(key, sound)):
			lexeme := "'" + escapeLexeme(word) + "'"
			// A typo in the lyrics needs another clue. Short corrections
			// and searches with just one word stay in titles and credits.
			if len(terms) == 1 || len(key) < 4 {
				lexeme += ":AB"
			}
			term.typos = append(term.typos, lexeme)
		}
	}
	if err := rows.Err(); err != nil {
		return q, fmt.Errorf("read spellings: %w", err)
	}

	equiv := make([]string, len(terms))
	all := make([]string, len(terms))
	allAllowTypos := true
	for i, t := range terms {
		forms := make([]string, 0, len(t.prefixes)+len(t.spellings)+len(t.typos))
		for _, prefix := range t.prefixes {
			forms = append(forms, BuildTSQuery(prefix))
		}
		for _, word := range t.spellings {
			forms = append(forms, "'"+escapeLexeme(word)+"'")
		}
		equiv[i] = anyForm(forms)
		all[i] = equiv[i]
		if len(t.typos) > 0 {
			all[i] = anyForm(append(forms, t.typos...))
		} else {
			allAllowTypos = false
		}
	}
	// Keep word order and repetitions before collapsing independent clues.
	// A guessed typo can retrieve a song but cannot prove a phrase.
	if len(equiv) > 1 {
		q.phrase = strings.Join(equiv, " <-> ")
	}
	q.equivalent = strings.Join(equiv, " & ")
	q.match = strings.Join(all, " & ")
	if len(greekPrefixes) > 0 && len(terms[0].typos) > 0 {
		q.greekPrefix = anyForm(greekPrefixes)
	}
	if allAllowTypos && len(terms) > 1 {
		// At least one real clue must survive spelling correction.
		q.match += " & " + anyForm(equiv)
	}
	// Punctuation can be part of a single indexed lexeme (a domain name,
	// for example). Preserve that reading alongside the split words.
	if literal != BuildTSQuery(strings.Join(words, " ")) {
		q.match = anyForm([]string{literal, q.match})
		q.equivalent = anyForm([]string{literal, q.equivalent})
	}
	q.clues = distinctClues(terms, equiv, all)
	return q, nil
}
