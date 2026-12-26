package store

import (
	"context"
	"time"

	"github.com/google/uuid"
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
