package store

import (
	"context"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

func AnonymousClickActor(visitor uuid.UUID) string {
	return "anon:" + visitor.String()
}

func UserClickActor(userID uuid.UUID) string {
	return "user:" + userID.String()
}

func (s *Store) RecordSongClick(ctx context.Context, songID uuid.UUID, actorKey string, authenticated bool) (bool, error) {
	if actorKey == "" {
		return false, fmt.Errorf("%w: a click needs an actor", ErrInvalid)
	}

	var counted *bool
	err := s.pool.QueryRow(ctx,
		`SELECT record_song_click($1, $2, $3)`, songID, actorKey, authenticated).Scan(&counted)
	if err != nil {
		return false, fmt.Errorf("record song click: %w", translateErr(err))
	}
	if counted == nil {
		return false, ErrNotFound
	}
	return *counted, nil
}

func (s *Store) SongPopularity(ctx context.Context, songID uuid.UUID) (SongPopularity, error) {
	var p SongPopularity
	err := s.pool.QueryRow(ctx, `
		SELECT COALESCE(sp.anon_clicks, 0), COALESCE(sp.user_clicks, 0),
		       COALESCE(sp.list_adds, 0), COALESCE(sp.list_users, 0),
		       COALESCE(sp.score, 0)
		FROM songs s
		LEFT JOIN song_popularity sp ON sp.song_id = s.id
		WHERE s.id = $1`, songID).Scan(
		&p.AnonymousClicks, &p.AuthenticatedClicks, &p.ListAdds, &p.ListUsers, &p.Score)
	if err != nil {
		return SongPopularity{}, fmt.Errorf("read song popularity: %w", translateErr(err))
	}
	return p, nil
}

func attachPopularity(results pgx.BatchResults, index map[uuid.UUID]*Song) error {
	rows, err := results.Query()
	if err != nil {
		return fmt.Errorf("query song popularity: %w", translateErr(err))
	}
	var songID uuid.UUID
	var p SongPopularity
	_, err = pgx.ForEachRow(rows, []any{
		uuidDest(&songID), &p.AnonymousClicks, &p.AuthenticatedClicks, &p.ListAdds, &p.ListUsers, &p.Score,
	}, func() error {
		if song := index[songID]; song != nil {
			song.Popularity = p
		}
		return nil
	})
	if err != nil {
		return fmt.Errorf("iterate song popularity: %w", err)
	}
	return nil
}

func (s *Store) PruneSongClicks(ctx context.Context) (int64, error) {
	tag, err := s.pool.Exec(ctx, `
		WITH expired AS (
			SELECT ctid FROM song_clicks
			WHERE last_counted_at < now() - interval '1 hour'
			ORDER BY last_counted_at
			LIMIT 1000 FOR UPDATE SKIP LOCKED
		)
		DELETE FROM song_clicks c USING expired e WHERE c.ctid = e.ctid`)
	if err != nil {
		return 0, fmt.Errorf("prune song clicks: %w", err)
	}
	return tag.RowsAffected(), nil
}
