package store

// A complete ordered phrase wins. Otherwise count distinct clues in any order.
// One more clue beats any tie-break. With equal coverage, a line beats a
// verse, and nearby words beat scattered ones. Give a refrain a small edge,
// once per song. Prefer an unedited reading anywhere in the lyrics over
// a guessed correction, even if the correction occurs in the chorus.
//
// A phrase already has maximum density. Computing it from distinct clues
// would mistake repeated words in the middle for gaps.
//
// The same ordering chooses the excerpt after pagination. Use only terms
// present in that passage, so a missing word or artist cannot spoil a cover.
// The uncorrelated OR query skips unrelated lines before counting clues.
func lyricRankingSQL(phrase string) string {
	return `
	WITH lyric_clues AS MATERIALIZED (
	  SELECT CASE WHEN equivalent <> expanded AND ts_filter(s.search_vector, '{D}') @@ equivalent
	               THEN equivalent ELSE expanded END AS term
	  FROM clues
	  WHERE ts_filter(s.search_vector, '{D}') @@ expanded
	), best AS (
	  SELECT p.body, p.first_line, p.last_line, hit.terms, hit.n, hit.ordered,
	         hit.n - 1
	           + CASE WHEN p.first_line = p.last_line THEN 0.55 ELSE 0.15 END
	           + CASE WHEN p.is_chorus THEN 0.08 ELSE 0 END
	           + CASE WHEN hit.ordered THEN 0.30
	                  WHEN hit.n >= 2 THEN 0.30 * app_lyric_density(p.words, hit.terms)
	                  ELSE 0 END
	             AS strength
	  FROM song_lyric_passages p
	  CROSS JOIN LATERAL (
	    SELECT count(*) AS n, array_agg(term) AS terms, p.words @@ ` + phrase + ` AS ordered
	    FROM lyric_clues WHERE p.words @@ term
	  ) hit
	  WHERE p.song_id = s.id AND hit.n > 0
	    AND p.words @@ (SELECT string_agg(fragment, ' | ')::tsquery FROM clues)
	  ORDER BY ordered DESC, strength DESC, p.first_line, p.last_line
	  LIMIT 1
	)`
}

// A single word needs no passage work until we display the page. Long
// pasted queries also use the original tsquery without spelling expansion.
func (q songQuery) headline(a *args, expanded, phrase, fallback string, cards bool) string {
	options := a.next(headlineOptions)
	// If no verse contains two clues, let ts_headline show both
	// fragments. Drop missing words and metadata from that query.
	passage := lyricRankingSQL(phrase) + `
		SELECT CASE WHEN best.n = 1 AND (SELECT count(*) FROM lyric_clues) > 1
		            THEN s.lyrics ELSE best.body END AS body,
		       best.first_line, best.last_line,
		       CASE WHEN best.ordered THEN ` + phrase + ` ELSE
		         (SELECT string_agg('(' || term::text || ')', ' & ')::tsquery
		          FROM lyric_clues WHERE best.n = 1 OR term = ANY(best.terms)) END AS matched
		FROM best`
	if len(q.clues) < 2 {
		passage = `SELECT p.body, p.first_line, p.last_line, CASE WHEN p.words @@ ` + phrase + `
			              THEN ` + phrase + ` ELSE ` + expanded + ` END AS matched
			FROM song_lyric_passages p
			WHERE p.song_id = s.id AND p.words @@ ` + expanded + `
			ORDER BY (p.words @@ ` + phrase + `) DESC, (p.first_line = p.last_line) DESC, p.is_chorus DESC,
			         p.first_line, p.last_line LIMIT 1`
	}
	// Keep the winning line intact, including punctuation. Only cards
	// need reading context. Add it after highlighting so a repeated word
	// on a neighboring line cannot displace the winning match.
	result := `ts_headline('public.app_simple', best.body, best.matched,
		       CASE WHEN length(best.body) <= 160 THEN ` + a.next(passageOptions) + `
		            ELSE ` + options + ` END)`
	join := ""
	if cards {
		result = `concat_ws(E'\n', neighbor.previous_line, ` + result + `, neighbor.next_line)`
		join = ` LEFT JOIN LATERAL (
			SELECT CASE WHEN p.first_line < best.first_line THEN p.body END AS previous_line,
			       CASE WHEN p.first_line > best.first_line THEN p.body END AS next_line
			FROM song_lyric_passages p
			WHERE best.first_line = best.last_line AND strpos(best.body, E'\n') = 0
			  AND p.song_id = s.id AND p.first_line IN (best.first_line - 1, best.first_line + 1)
			  AND p.last_line = p.first_line AND length(p.body) <= 160
			ORDER BY p.first_line LIMIT 1
		) neighbor ON true`
	}
	return `coalesce((
		SELECT ` + result + ` FROM (` + passage + `) best` + join + `
	), ts_headline('public.app_simple', s.lyrics, ` + fallback + `, ` + options + `))`
}
