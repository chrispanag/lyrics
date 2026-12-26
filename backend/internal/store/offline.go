package store

import (
	"context"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// OfflineList is one ordered list in the signed-in reader manifest.
type OfflineList struct {
	ID    uuid.UUID        `json:"id"`
	Name  string           `json:"name"`
	Songs []OfflineVersion `json:"songs"`
}

// OfflineVersion identifies cached lyrics and carries their current credit names.
type OfflineVersion struct {
	ID        uuid.UUID `json:"id"`
	UpdatedAt time.Time `json:"updated_at"`
	Credits   []string  `json:"credits"`
}

// OfflineLists reads membership and versions in one snapshot. Cascading
// deletions and edits to songs need not touch the parent list timestamp.
func (s *Store) OfflineLists(ctx context.Context, owner uuid.UUID) ([]OfflineList, error) {
	rows, err := s.pool.Query(ctx, `
 SELECT l.id,l.name,s.id,s.updated_at,
   ARRAY(SELECT p.name FROM song_credits sc JOIN people p ON p.id=sc.person_id
         WHERE sc.song_id=s.id ORDER BY sc.role,sc.position,p.name)
 FROM lists l LEFT JOIN list_items li ON li.list_id=l.id
 LEFT JOIN songs s ON s.id=li.song_id
 WHERE l.owner_id=$1
 ORDER BY l.is_default DESC,l.created_at DESC,l.id,li.position,li.added_at,li.song_id`, owner)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	lists := []OfflineList{}
	for rows.Next() {
		var id uuid.UUID
		var name string
		var songID *uuid.UUID
		var updated *time.Time
		var credits []string
		if err := rows.Scan(&id, &name, &songID, &updated, &credits); err != nil {
			return nil, err
		}
		if len(lists) == 0 || lists[len(lists)-1].ID != id {
			lists = append(lists, OfflineList{ID: id, Name: name, Songs: []OfflineVersion{}})
		}
		if songID != nil {
			list := &lists[len(lists)-1]
			list.Songs = append(list.Songs, OfflineVersion{ID: *songID, UpdatedAt: *updated, Credits: credits})
		}
	}
	return lists, rows.Err()
}

// OfflineSong holds only the fields the offline reader saves.
type OfflineSong struct {
	ID        uuid.UUID `json:"id"`
	Slug      string    `json:"slug"`
	Title     string    `json:"title"`
	AltTitle  *string   `json:"alt_title"`
	Language  string    `json:"language"`
	Lyrics    string    `json:"lyrics"`
	UpdatedAt time.Time `json:"updated_at"`
}

// OfflineSongs only supplies songs currently in the caller's own lists.
// Membership may have changed since the manifest was read.
func (s *Store) OfflineSongs(ctx context.Context, owner uuid.UUID, ids []uuid.UUID) ([]OfflineSong, error) {
	return queryAll(ctx, s, "offline songs", `
  SELECT s.id, s.slug, s.title, s.alt_title, s.language, s.lyrics, s.updated_at
  FROM songs s
  WHERE s.id = ANY($2) AND EXISTS (
   SELECT FROM lists l JOIN list_items li ON li.list_id = l.id
   WHERE l.owner_id = $1 AND li.song_id = s.id
  )`, func(row pgx.Row, song *OfflineSong) error {
		return row.Scan(&song.ID, &song.Slug, &song.Title, &song.AltTitle, &song.Language, &song.Lyrics, &song.UpdatedAt)
	}, owner, ids)
}
