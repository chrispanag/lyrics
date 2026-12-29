package store

import (
	"fmt"
	"strconv"
	"strings"
	"unicode"
)

func BuildTSQuery(raw string) string {
	return buildTSQuery(raw, " & ")
}

func buildTSQuery(raw, join string) string {
	fields := strings.FieldsFunc(raw, unicode.IsSpace)

	terms := make([]string, 0, len(fields))
	for _, field := range fields {
		if !hasSearchableRune(field) {
			continue
		}
		term := prefixLexeme(field)
		word := strings.TrimRightFunc(field, func(r rune) bool {
			return !unicode.IsLetter(r) && !unicode.IsDigit(r)
		})
		switch {
		case strings.HasSuffix(word, "Σ"), strings.HasSuffix(word, "σ"):
			final := word[:len(word)-len("σ")] + "ς" + field[len(word):]
			term = "(" + term + " | " + prefixLexeme(final) + ")"
		case strings.HasSuffix(word, "ς"):
			other := strings.TrimSuffix(word, "ς") + "σ" + field[len(word):]
			term = "(" + term + " | '" + escapeLexeme(other) + "')"
		}
		terms = append(terms, term)
	}

	return strings.Join(terms, join)
}

func prefixLexeme(field string) string { return "'" + escapeLexeme(field) + "':*" }

func escapeLexeme(term string) string {
	term = strings.ReplaceAll(term, `\`, `\\`)
	return strings.ReplaceAll(term, "'", "''")
}

const likeEscape = `\`

func escapeLike(s string) string {
	r := strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)
	return r.Replace(s)
}

func hasSearchableRune(s string) bool {
	for _, r := range s {
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			return true
		}
	}
	return false
}

type args struct {
	values []any
}

func (a *args) next(v any) string {
	a.values = append(a.values, v)
	return "$" + strconv.Itoa(len(a.values))
}

const weightArray = `'{0.1,0.3,0.6,1.0}'::float4[]`

const (
	SnippetStartSel = "⟦"
	SnippetStopSel  = "⟧"
)

const (
	headlineSelectors = "StartSel=" + SnippetStartSel + ",StopSel=" + SnippetStopSel
	headlineOptions   = headlineSelectors + ",MaxFragments=2,MinWords=4,MaxWords=16,FragmentDelimiter= … "
	passageOptions    = headlineSelectors + ",HighlightAll=true"
)

func (a *args) tsquery(expression string) string {
	return "(SELECT to_tsquery('public.app_simple', " + a.next(expression) + "))"
}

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
		if q.phrase != "" {
			base += ` + CASE WHEN EXISTS (
				SELECT FROM song_lyric_passages p
				WHERE p.song_id = s.id AND p.words @@ ` + phrase + `
			) THEN 1 ELSE 0 END`
		}
		return base + " + " + proximity
	}
	proximity = "CASE WHEN s.search_vector @@ " + expanded + " THEN " + proximity + " ELSE 0 END"
	return base + " + " + clueScore(proximity, phrase)
}
