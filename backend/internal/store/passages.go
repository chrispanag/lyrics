package store

// Each passage gets credit for its distinct clues, regardless of query order.
// One more clue beats any tie-break. With equal coverage, a line beats a
// verse, and nearby words beat scattered ones. Give a refrain a small edge,
// once per song. An adjacent cover has density 0.1 with the D weight.
//
// The same ordering chooses the excerpt after pagination. Use only terms
// present in that passage, so a missing word or artist cannot spoil a cover.
// The uncorrelated OR query skips unrelated lines before counting clues.
const bestPassage = `
	SELECT p.body, hit.matched, hit.n,
	       hit.n - 1
	         + CASE WHEN p.first_line = p.last_line THEN 0.55 ELSE 0.15 END
	         + CASE WHEN p.is_chorus THEN 0.08 ELSE 0 END
	         + 0.30 * least(1.0, 10 * ts_rank_cd(` + weightArray + `, p.words, hit.matched, 0))
	           AS strength
	FROM song_lyric_passages p
	CROSS JOIN LATERAL (
	  SELECT count(*) AS n, string_agg(fragment, ' & ')::tsquery AS matched
	  FROM clues WHERE p.words @@ expanded
	) hit
	WHERE p.song_id = s.id AND hit.n > 0
	  AND p.words @@ (SELECT string_agg(fragment, ' | ')::tsquery FROM clues)
	ORDER BY strength DESC, p.first_line, p.last_line
	LIMIT 1`

// A single word needs no passage work until we display the page. Long
// pasted queries also use the original tsquery without spelling expansion.
func (q songQuery) headline(a *args, expanded string) string {
	options := a.next(headlineOptions)
	passage := bestPassage
	if len(q.clues) < 2 {
		passage = `SELECT p.body, ` + expanded + ` AS matched
			FROM song_lyric_passages p
			WHERE p.song_id = s.id AND p.words @@ ` + expanded + `
			ORDER BY (p.first_line = p.last_line) DESC, p.is_chorus DESC,
			         p.first_line, p.last_line LIMIT 1`
	}
	// Keep short lines intact, including punctuation after the last word.
	// Retain the whole-song fallback for metadata or cross-verse searches.
	return `coalesce((
		SELECT ts_headline('public.app_simple', best.body, best.matched,
		       CASE WHEN length(best.body) <= 160 THEN ` + a.next(passageOptions) + `
		            ELSE ` + options + ` END)
		FROM (` + passage + `) best
	), ts_headline('public.app_simple', s.lyrics, ` + expanded + `, ` + options + `))`
}
