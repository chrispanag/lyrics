package store

import (
	"context"
	"fmt"
	"strings"
	"unicode"
	"unicode/utf8"

	"golang.org/x/text/unicode/norm"
)

// Look up all the words in one round trip. The first branch is a B-tree
// prefix scan (sound is ASCII in C collation). The second uses the deletion
// GIN index. Neither walks the catalog or compares whole bodies of lyrics.
const spellingSQL = `
	WITH input AS MATERIALIZED (
		SELECT ord, app_norm(term) AS term, app_search_sound(spelling) AS k
		FROM unnest($1::text[]) WITH ORDINALITY AS t(term, ord)
		-- Also try visual Greeklish (x for χ, h for η, w for ω).
		-- The primary reading keeps x for ξ in e.g. Alexiou.
		CROSS JOIN LATERAL (
			SELECT term AS spelling
			UNION ALL SELECT translate(replace(lower(term), 'th', 'θ'), 'xhw', 'χηω')
			WHERE replace(lower(term), 'th', '') ~ '[xhw]'
		) spellings
		WHERE length(term) BETWEEN 2 AND 32
	)
	SELECT ord, k, word, sound, term COLLATE "C" ~ '^[a-z]+$' AND word COLLATE "C" ~ '^[a-z]+$'
	FROM input CROSS JOIN LATERAL (
		(SELECT word, sound FROM search_words
		 WHERE sound >= k AND sound < k || '{'
		   AND (length(k) >= 3 OR sound = k)
		   AND NOT starts_with(word, term)
		 ORDER BY sound, word LIMIT 16)
		UNION ALL
		(SELECT word, sound FROM search_words
		 WHERE (length(k) >= 4 OR ($2 AND length(k) = 3 AND length(word) >= 4))
		   AND app_search_deletions(sound) && app_search_deletions(k)
		   AND NOT starts_with(sound, k) AND NOT starts_with(word, term)
		 ORDER BY similarity(word, term) DESC, word LIMIT 16)
	) alternatives
	WHERE k COLLATE "C" ~ '^[a-z]{2,32}$'`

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
	forms []string // original prefix and equivalent spellings
	typos []string // whole words only
}

func anyForm(forms []string) string {
	if len(forms) == 1 {
		return forms[0]
	}
	return "(" + strings.Join(forms, " | ") + ")"
}

type songQuery struct {
	raw        string
	literal    string
	equivalent string
	match      string
	fallback   string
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
		terms[i].forms = []string{BuildTSQuery(word)}
		if greek := greekKeyboard(word); greek != "" {
			terms[i].forms = append(terms[i].forms, BuildTSQuery(greek))
		}
	}

	rows, err := s.pool.Query(ctx, spellingSQL, words, len(words) > 1)
	if err != nil {
		return q, fmt.Errorf("search spellings: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var ord int
		var key, word, sound string
		var bothLatin bool
		if err := rows.Scan(&ord, &key, &word, &sound, &bothLatin); err != nil {
			return q, fmt.Errorf("scan spelling: %w", err)
		}
		term := &terms[ord-1]
		lexeme := "'" + escapeLexeme(word) + "'"
		// Folding double letters helps with Greeklish, but English words
		// such as "god" and "good" must still obey the limits on typos.
		phonetic := strings.HasPrefix(sound, key)
		switch {
		case phonetic && !bothLatin:
			term.forms = append(term.forms, lexeme)
		case len(term.typos) < 6 && (phonetic || oneEdit(key, sound)):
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
		equiv[i] = anyForm(t.forms)
		all[i] = equiv[i]
		if len(t.typos) > 0 {
			all[i] = anyForm(append(t.forms, t.typos...))
		} else {
			allAllowTypos = false
		}
	}
	q.equivalent = strings.Join(equiv, " & ")
	q.match = strings.Join(all, " & ")
	if allAllowTypos && len(terms) > 1 {
		// At least one real clue must survive spelling correction.
		q.match += " & " + anyForm(equiv)
	}
	// Punctuation can be part of a single indexed lexeme (a domain name,
	// for example). Preserve that reading alongside the split words.
	if literal != BuildTSQuery(strings.Join(words, " ")) {
		q.match = anyForm([]string{literal, q.match})
	}
	q.fallback = missingWordQuery(words, equiv)
	return q, nil
}

// Only after zero results, allow one misremembered word in a short line.
// Keep two substantial clues and never combine omissions with edit guesses.
func missingWordQuery(words, equiv []string) string {
	if len(words) < 4 || len(words) > 8 {
		return ""
	}
	var choices []string
	for i := range words {
		var kept []string
		clues := 0
		for j, w := range words {
			if i == j {
				continue
			}
			kept = append(kept, equiv[j])
			if utf8.RuneCountInString(w) >= 4 {
				clues++
			}
		}
		if clues >= 2 {
			choices = append(choices, "("+strings.Join(kept, " & ")+")")
		}
	}
	return strings.Join(choices, " | ")
}
