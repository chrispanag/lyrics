package store

import (
	"context"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// PersonalNote carries just enough song metadata to browse and page through
// My notes without downloading the entire catalog entry for each annotation.
type PersonalNote struct {
	ID       uuid.UUID `json:"id"`
	Slug     string    `json:"slug"`
	Title    string    `json:"title"`
	Language string    `json:"language"`
	Body     string    `json:"body"`
}

// PersonalNotes returns all notes belonging to the signed-in reader.
func (s *Store) PersonalNotes(ctx context.Context, owner uuid.UUID) ([]PersonalNote, error) {
	return queryAll(ctx, s, "personal notes", `
		SELECT s.id, s.slug, s.title, s.language, n.body
		FROM personal_notes n JOIN songs s ON s.id = n.song_id
		WHERE n.owner_id = $1 ORDER BY s.title, s.id`, func(row pgx.Row, n *PersonalNote) error {
		return row.Scan(&n.ID, &n.Slug, &n.Title, &n.Language, &n.Body)
	}, owner)
}

// SavePersonalNote creates or replaces the reader’s note on a song.
func (s *Store) SavePersonalNote(ctx context.Context, owner, song uuid.UUID, body string) error {
	_, err := s.pool.Exec(ctx, `
		INSERT INTO personal_notes (owner_id, song_id, body) VALUES ($1, $2, $3)
		ON CONFLICT (owner_id, song_id) DO UPDATE SET body = EXCLUDED.body`, owner, song, body)
	return translateErr(err)
}

// DeletePersonalNote is idempotent so an interrupted sync can be replayed.
func (s *Store) DeletePersonalNote(ctx context.Context, owner, song uuid.UUID) error {
	_, err := s.pool.Exec(ctx, "DELETE FROM personal_notes WHERE owner_id=$1 AND song_id=$2", owner, song)
	return translateErr(err)
}
