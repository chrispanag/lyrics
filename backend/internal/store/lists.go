package store

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

const listColumns = `l.id, l.owner_id, l.name, l.description, l.is_public, l.is_default,
	l.created_at, l.updated_at,
	(SELECT count(*) FROM list_items li WHERE li.list_id = l.id)`

func scanList(row pgx.Row, l *List) error {
	return row.Scan(&l.ID, &l.OwnerID, &l.Name, &l.Description, &l.IsPublic, &l.IsDefault,
		&l.CreatedAt, &l.UpdatedAt, &l.ItemCount)
}

// ListsForOwner returns every list belonging to a user, default list first.
func (s *Store) ListsForOwner(ctx context.Context, ownerID uuid.UUID) ([]List, error) {
	return queryAll(ctx, s, "lists", `
		SELECT `+listColumns+`
		FROM lists l
		WHERE l.owner_id = $1
		ORDER BY l.is_default DESC, l.created_at DESC`, scanList, ownerID)
}

// PublicLists returns a page of public lists' addresses, for the sitemap, plus
// how many public lists there are. Oldest first with the id as tiebreak: a
// total order in which a list created mid-walk appends rather than shifting a
// row across a page boundary. Not one in which a list *published* mid-walk
// does: it slots in at its creation date, as an unpublished or deleted one
// leaves a gap. That costs one sitemap a duplicate and an omission, healed by
// the next crawl; a `published_at` column would close it, and was judged not
// worth a migration. Nothing but the address and the last change:
// whose list it is, and what is in it, are for the list's own page.
func (s *Store) PublicLists(ctx context.Context, limit, offset int) ([]PublicList, int, error) {
	total, err := s.count(ctx, "count public lists", `SELECT count(*) FROM lists WHERE is_public`)
	if err != nil || total == 0 {
		return nil, total, err
	}
	lists, err := queryAll(ctx, s, "public lists", `
		SELECT id, updated_at
		FROM lists
		WHERE is_public
		ORDER BY created_at ASC, id ASC
		LIMIT $1 OFFSET $2`, func(row pgx.Row, l *PublicList) error {
		return row.Scan(&l.ID, &l.UpdatedAt)
	}, limit, offset)
	return lists, total, err
}

// GetList loads a list without its songs.
func (s *Store) GetList(ctx context.Context, id uuid.UUID) (*List, error) {
	var l List
	if err := scanList(s.pool.QueryRow(ctx, `SELECT `+listColumns+` FROM lists l WHERE l.id = $1`, id), &l); err != nil {
		return nil, translateErr(err)
	}
	return &l, nil
}

// SongsInList loads a list's songs in curated order. The list row is not
// re-read; every caller already holds it.
func (s *Store) SongsInList(ctx context.Context, listID uuid.UUID) ([]Song, error) {
	return s.collectSongs(ctx, `
		SELECT `+songSummaryColumns+`
		FROM list_items li
		JOIN songs s ON s.id = li.song_id
		WHERE li.list_id = $1
		ORDER BY li.position ASC, li.added_at ASC, li.song_id ASC`, []any{listID}, songPage{})
}

// CreateList adds a named list for a user.
func (s *Store) CreateList(ctx context.Context, ownerID uuid.UUID, name string, description *string, isPublic bool) (*List, error) {
	name, err := requireName("list", name)
	if err != nil {
		return nil, err
	}

	// `AS l` so RETURNING can use listColumns verbatim.
	var l List
	err = scanList(s.pool.QueryRow(ctx, `
		INSERT INTO lists AS l (owner_id, name, description, is_public)
		VALUES ($1, $2, $3, $4)
		RETURNING `+listColumns, ownerID, name, description, isPublic), &l)
	if err != nil {
		return nil, fmt.Errorf("create list: %w", translateErr(err))
	}
	return &l, nil
}

// CopyList duplicates a list, entries included, under a new owner and name.
// The caller decides whether the source may be read. A copy always starts
// private.
func (s *Store) CopyList(ctx context.Context, srcID, ownerID uuid.UUID, name string) (*List, error) {
	name, err := requireName("list", name)
	if err != nil {
		return nil, err
	}

	var l List
	err = s.inTx(ctx, func(tx pgx.Tx) error {
		// Selecting from the source makes one deleted since the caller's read
		// insert nothing, which translateErr reports as ErrNotFound.
		var newID uuid.UUID
		if err := tx.QueryRow(ctx, `
			INSERT INTO lists (owner_id, name, description, is_public)
			SELECT $1, $2, src.description, false
			FROM lists src
			WHERE src.id = $3
			RETURNING id`, ownerID, name, srcID).Scan(&newID); err != nil {
			return fmt.Errorf("copy list: %w", translateErr(err))
		}

		// Positions are scoped to a list, so copying them verbatim reproduces
		// the curated order without renumbering.
		if _, err := tx.Exec(ctx, `
			INSERT INTO list_items (list_id, song_id, position)
			SELECT $1, song_id, position FROM list_items WHERE list_id = $2`, newID, srcID); err != nil {
			return fmt.Errorf("copy list items: %w", translateErr(err))
		}

		// Re-read instead of RETURNING from the insert above: listColumns counts
		// entries, and at that point the copy still has none.
		return scanList(tx.QueryRow(ctx, `SELECT `+listColumns+` FROM lists l WHERE l.id = $1`, newID), &l)
	})
	if err != nil {
		return nil, err
	}
	return &l, nil
}

// ListUpdate carries the mutable fields of a list. A nil field is left alone.
//
// Description needs the extra SetDescription flag because nil is a meaningful
// value for it — clearing a description — which a lone pointer cannot express.
type ListUpdate struct {
	Name           *string
	Description    *string
	SetDescription bool
	IsPublic       *bool
}

// UpdateList applies a partial update.
func (s *Store) UpdateList(ctx context.Context, id uuid.UUID, u ListUpdate) (*List, error) {
	a := &args{}
	idParam := a.next(id)

	var sets []string
	if u.Name != nil {
		name, err := requireName("list", *u.Name)
		if err != nil {
			return nil, err
		}
		sets = append(sets, "name = "+a.next(name))
	}
	if u.SetDescription {
		sets = append(sets, "description = "+a.next(u.Description))
	}
	if u.IsPublic != nil {
		sets = append(sets, "is_public = "+a.next(*u.IsPublic))
	}
	if len(sets) == 0 {
		return s.GetList(ctx, id)
	}

	query := fmt.Sprintf(`UPDATE lists AS l SET %s WHERE l.id = %s RETURNING %s`,
		strings.Join(sets, ", "), idParam, listColumns)

	var l List
	if err := scanList(s.pool.QueryRow(ctx, query, a.values...), &l); err != nil {
		return nil, translateErr(err)
	}
	return &l, nil
}

// DeleteList removes a list and its entries.
func (s *Store) DeleteList(ctx context.Context, id uuid.UUID) error {
	return s.execExpectingRow(ctx, "delete list", `DELETE FROM lists WHERE id = $1`, id)
}

// editItems serializes changes to one list before reading positions. A
// successful change touches the list for the sitemap. A duplicate add does not.
func (s *Store) editItems(ctx context.Context, id uuid.UUID, edit func(pgx.Tx) (bool, error)) (time.Time, error) {
	var updated time.Time
	err := s.inTx(ctx, func(tx pgx.Tx) error {
		var locked uuid.UUID
		if err := tx.QueryRow(ctx, `SELECT id FROM lists WHERE id = $1 FOR NO KEY UPDATE`, id).Scan(&locked); err != nil {
			return translateErr(err)
		}
		changed, err := edit(tx)
		if err != nil || !changed {
			return err
		}
		err = tx.QueryRow(ctx, `UPDATE lists SET updated_at = now() WHERE id = $1 RETURNING updated_at`, id).Scan(&updated)
		return translateErr(err)
	})
	return updated, err
}

// AddSongToList appends a song. Re-adding a song is an idempotent no-op.
func (s *Store) AddSongToList(ctx context.Context, listID, songID uuid.UUID) error {
	_, err := s.editItems(ctx, listID, func(tx pgx.Tx) (bool, error) {
		tag, err := tx.Exec(ctx, `
			INSERT INTO list_items (list_id, song_id, position)
			VALUES ($1, $2, coalesce((SELECT max(position) + 1 FROM list_items WHERE list_id = $1), 0))
			ON CONFLICT (list_id, song_id) DO NOTHING`, listID, songID)
		return tag.RowsAffected() != 0, translateErr(err)
	})
	return err
}

// RemoveSongFromList drops an entry.
func (s *Store) RemoveSongFromList(ctx context.Context, listID, songID uuid.UUID) error {
	_, err := s.editItems(ctx, listID, func(tx pgx.Tx) (bool, error) {
		tag, err := tx.Exec(ctx, `DELETE FROM list_items WHERE list_id = $1 AND song_id = $2`, listID, songID)
		if err != nil {
			return false, translateErr(err)
		}
		if tag.RowsAffected() == 0 {
			return false, ErrNotFound
		}
		return true, nil
	})
	return err
}

// MoveSong places one song before another or at the end if beforeID is nil.
// Rank the current order first (removals can leave gaps), then give the
// moving row the target's rank, winning the tie. A missing target or source
// produces no rows and changes nothing.
func (s *Store) MoveSong(ctx context.Context, listID, songID uuid.UUID, beforeID *uuid.UUID) (time.Time, error) {
	return s.editItems(ctx, listID, func(tx pgx.Tx) (bool, error) {
		tag, err := tx.Exec(ctx, `
			WITH ranked AS (
			  SELECT song_id, row_number() OVER (ORDER BY position, added_at, song_id) AS n
			  FROM list_items WHERE list_id = $1
			), target AS (
			  SELECT n FROM ranked WHERE song_id = $3
			  UNION ALL SELECT NULL::bigint WHERE $3::uuid IS NULL
			), moved AS (
			  SELECT r.song_id, row_number() OVER (
			    ORDER BY CASE WHEN r.song_id = $2 THEN t.n ELSE r.n END NULLS LAST,
			             (r.song_id = $2) DESC
			  ) - 1 AS position
			  FROM ranked r CROSS JOIN target t
			  WHERE EXISTS (SELECT 1 FROM ranked WHERE song_id = $2)
			)
			UPDATE list_items li SET position = m.position
			FROM moved m WHERE li.list_id = $1 AND li.song_id = m.song_id
			AND (li.position <> m.position OR li.song_id = $2)`, listID, songID, beforeID)
		if err != nil {
			return false, fmt.Errorf("move song: %w", translateErr(err))
		}
		if tag.RowsAffected() == 0 {
			return false, ErrNotFound
		}
		return true, nil
	})
}

// ReorderList rewrites entry positions to match the given song order. Songs
// omitted are pushed after the ordered ones, so a stale client cannot drop them.
// The ids must be distinct: a repeat is indistinguishable from a song not in the
// list and returns ErrNotFound, so callers reject duplicates first.
func (s *Store) ReorderList(ctx context.Context, listID uuid.UUID, songIDs []uuid.UUID) (time.Time, error) {
	return s.editItems(ctx, listID, func(tx pgx.Tx) (bool, error) {
		// WITH ORDINALITY numbers the array from 1, and positions start at 0.
		tag, err := tx.Exec(ctx, `
			UPDATE list_items li SET position = ordered.pos - 1
			FROM unnest($2::uuid[]) WITH ORDINALITY AS ordered(song_id, pos)
			WHERE li.list_id = $1 AND li.song_id = ordered.song_id`, listID, songIDs)
		if err != nil {
			return false, fmt.Errorf("reorder list: %w", translateErr(err))
		}
		// One row per id, or some id names a song this list does not hold.
		if tag.RowsAffected() != int64(len(songIDs)) {
			return false, fmt.Errorf("%w: %d of %d songs are in this list",
				ErrNotFound, tag.RowsAffected(), len(songIDs))
		}
		// Push anything not mentioned to the end, preserving relative order.
		_, err = tx.Exec(ctx, `
			UPDATE list_items SET position = $2 + position
			WHERE list_id = $1 AND song_id <> ALL($3)`, listID, len(songIDs), songIDs)
		if err != nil {
			return false, fmt.Errorf("reposition remaining list items: %w", translateErr(err))
		}
		return true, nil
	})
}

// ListIDsContainingSong reports which of a user's lists already hold a song, so
// the UI can render the correct toggle state without a request per list.
func (s *Store) ListIDsContainingSong(ctx context.Context, ownerID, songID uuid.UUID) ([]uuid.UUID, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT li.list_id
		FROM list_items li
		JOIN lists l ON l.id = li.list_id
		WHERE l.owner_id = $1 AND li.song_id = $2`, ownerID, songID)
	if err != nil {
		return nil, fmt.Errorf("query lists containing song: %w", translateErr(err))
	}
	defer rows.Close()

	ids := []uuid.UUID{}
	for rows.Next() {
		var id uuid.UUID
		if err := rows.Scan(&id); err != nil {
			return nil, fmt.Errorf("scan list id: %w", err)
		}
		ids = append(ids, id)
	}
	return ids, rows.Err()
}
