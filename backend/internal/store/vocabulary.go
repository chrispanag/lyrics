package store

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5"
)

func (s *Store) ReconcileSearchWords(ctx context.Context) (added, removed int64, err error) {
	err = s.inTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, "LOCK TABLE songs IN SHARE MODE NOWAIT"); err != nil {
			return fmt.Errorf("lock songs for vocabulary maintenance: %w", err)
		}
		return tx.QueryRow(ctx, `
   WITH live AS MATERIALIZED (
    SELECT DISTINCT w.word FROM songs s
    CROSS JOIN LATERAL app_search_words(s.search_vector) AS w(word)
   ), added AS (
    INSERT INTO search_words (word)
    SELECT word FROM live ON CONFLICT DO NOTHING RETURNING 1
   ), removed AS (
    DELETE FROM search_words sw
    WHERE NOT EXISTS (SELECT FROM live WHERE live.word=sw.word)
    RETURNING 1
   )
   SELECT (SELECT count(*) FROM added), (SELECT count(*) FROM removed)`).Scan(&added, &removed)
	})
	if err != nil {
		return 0, 0, err
	}
	return added, removed, nil
}
