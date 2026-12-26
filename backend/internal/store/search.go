package store

import (
	"fmt"
	"strconv"
	"strings"
	"unicode"
)

// BuildTSQuery turns raw user input into a tsquery expression: each term a
// quoted lexeme with `:*`, joined by `&`. Quoting makes the tsquery operators
// inert without stripping characters. Every term gets `:*` because the index is
// unstemmed and prefix matching is the only recall for Greek inflection.
//
// Returns "" when no term is usable, which callers treat as "no full-text
// component"; an empty quoted lexeme would be a syntax error in to_tsquery.
func BuildTSQuery(raw string) string {
	return buildTSQuery(raw, " & ")
}

func buildTSQuery(raw, join string) string {
	fields := strings.FieldsFunc(raw, unicode.IsSpace)

	terms := make([]string, 0, len(fields))
	for _, field := range fields {
		// A term of only punctuation yields no lexemes. Postgres tolerates that
		// with a notice, but there is no reason to send it.
		if !hasSearchableRune(field) {
			continue
		}
		// Lowercasing Σ produces σ even at the end of a word. Keep
		// the original prefix (it may still be mid-word) and let the
		// same query highlight either spelling in the original lyrics.
		term := prefixLexeme(field)
		word := strings.TrimRightFunc(field, func(r rune) bool {
			return !unicode.IsLetter(r) && !unicode.IsDigit(r)
		})
		switch {
		case strings.HasSuffix(word, "Σ"), strings.HasSuffix(word, "σ"):
			final := word[:len(word)-len("σ")] + "ς" + field[len(word):]
			term = "(" + term + " | " + prefixLexeme(final) + ")"
		case strings.HasSuffix(word, "ς"):
			// A genuine final sigma can match an all-caps source,
			// but φως should not pick up a new prefix like φωσφόρος.
			other := strings.TrimSuffix(word, "ς") + "σ" + field[len(word):]
			term = "(" + term + " | '" + escapeLexeme(other) + "')"
		}
		terms = append(terms, term)
	}

	return strings.Join(terms, join)
}

func prefixLexeme(field string) string { return "'" + escapeLexeme(field) + "':*" }

// escapeLexeme makes a raw term safe inside a quoted tsquery lexeme by doubling
// `'` (ends the lexeme) and `\` (tsquery's escape; a trailing one swallows the
// closing quote and to_tsquery raises an unclassified 500 on a public route).
func escapeLexeme(term string) string {
	// Backslashes first: doubling quotes introduces no backslashes, but doubling
	// backslashes after the quotes would leave the added ones unescaped.
	term = strings.ReplaceAll(term, `\`, `\\`)
	return strings.ReplaceAll(term, "'", "''")
}

// likeEscape is the ESCAPE character every LIKE in this package pairs with
// escapeLike.
const likeEscape = `\`

// escapeLike neutralizes the LIKE wildcards in user input, so `%` and `_`
// match literally. Not an injection guard; the pattern is still bound.
func escapeLike(s string) string {
	r := strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)
	return r.Replace(s)
}

// hasSearchableRune reports whether a term contains anything the text search
// parser could turn into a lexeme.
func hasSearchableRune(s string) bool {
	for _, r := range s {
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			return true
		}
	}
	return false
}

// args accumulates positional query parameters and hands back the `$N`
// placeholder for each, so filter fragments can be assembled in any order
// without hand-counting indexes.
type args struct {
	values []any
}

func (a *args) next(v any) string {
	a.values = append(a.values, v)
	return "$" + strconv.Itoa(len(a.values))
}

// weightArray is ts_rank_cd's {D,C,B,A} vector for the setweight labels in
// migration 000003. The float4[] cast is required: ts_rank_cd has no overload
// for an untyped array literal.
const weightArray = `'{0.1,0.3,0.6,1.0}'::float4[]`

// Snippet highlight delimiters. Never `<b>`: ts_headline returns lyrics
// verbatim, so HTML delimiters would make them a stored XSS vector. The client
// splits on these sentinels and builds elements itself.
const (
	SnippetStartSel = "⟦" // ⟦
	SnippetStopSel  = "⟧" // ⟧
)

// headlineOptions configures ts_headline. Two short fragments read better on a
// phone than one long one.
const (
	headlineSelectors = "StartSel=" + SnippetStartSel + ",StopSel=" + SnippetStopSel
	headlineOptions   = headlineSelectors + ",MaxFragments=2,MinWords=4,MaxWords=16,FragmentDelimiter= … "
	passageOptions    = headlineSelectors + ",HighlightAll=true"
)

// An uncorrelated subquery keeps PostgreSQL from reparsing the expanded
// search once per row when pgx switches to a generic plan.
func (a *args) tsquery(expression string) string {
	return "(SELECT to_tsquery('public.app_simple', " + a.next(expression) + "))"
}

// Normalization 32 keeps proximity below one, so a repeated chorus cannot
// outrank an exact title. Only sound out titles matching every term.
func (q songQuery) score(a *args, expanded, phrase string) string {
	raw := a.next(q.raw)
	base := fmt.Sprintf(`(
		CASE
		  WHEN s.normalized_title = %[1]s THEN 13
		  WHEN app_norm(s.alt_title) = %[1]s THEN 12
		  WHEN starts_with(s.normalized_title, %[1]s) THEN 11
		  WHEN ts_filter(s.search_vector, '{A}') @@ %[2]s THEN
		    CASE
		      WHEN app_search_sound(s.title) = %[3]s THEN 10
		      WHEN starts_with(app_search_sound(s.title), %[3]s) THEN 8
		      ELSE 6
		    END
		  WHEN ts_filter(s.search_vector, '{A,B}') @@ %[2]s THEN 4
		  ELSE 0
		END +
		CASE
		  WHEN s.search_vector @@ %[4]s THEN 3
		  WHEN s.search_vector @@ %[5]s THEN 2
		  ELSE 0
		END
	)`, "(SELECT app_norm("+raw+"))", expanded, "(SELECT app_search_sound("+raw+"))",
		a.tsquery(q.literal), a.tsquery(q.equivalent))
	proximity := "ts_rank_cd(" + weightArray + ", s.search_vector, " + expanded + ", 32)"
	if len(q.clues) < 2 {
		// Repeating a single clue still requires adjacent positions.
		if q.phrase != "" {
			base += ` + CASE WHEN EXISTS (
				SELECT FROM song_lyric_passages p
				WHERE p.song_id = s.id AND p.words @@ ` + phrase + `
			) THEN 1 ELSE 0 END`
		}
		return base + " + " + proximity
	}
	// A partial match has no cover for the full query. Avoid walking
	// all positions in ts_rank_cd to rediscover its zero proximity.
	proximity = "CASE WHEN s.search_vector @@ " + expanded + " THEN " + proximity + " ELSE 0 END"
	return base + " + " + clueScore(proximity, phrase)
}
