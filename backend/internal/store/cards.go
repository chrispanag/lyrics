package store

import (
	"context"
	"fmt"
	"slices"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// SongCard carries just what the catalog and quick search render.
type SongCard struct {
	CardMatch
	ID          uuid.UUID   `json:"id"`
	Title       string      `json:"title"`
	Slug        string      `json:"slug"`
	Language    string      `json:"language"`
	ReleaseYear *int        `json:"release_year"`
	Snippet     *string     `json:"snippet,omitempty"`
	Byline      string      `json:"byline"`
	Genres      []CardGenre `json:"genres"`
}

// CardMatch identifies matching metadata without changing the canonical
// title or the first recording's byline. Only search cards populate it.
type CardMatch struct {
	MatchedTitle    bool     `json:"matched_title,omitempty"`
	MatchedAltTitle *string  `json:"matched_alt_title,omitempty"`
	MatchedCredits  []string `json:"matched_credits,omitempty"`
	RemainingByline *string  `json:"remaining_byline,omitempty"`
}

// Only inspect names when a B-weighted word matched. The first recording
// can omit the performer the reader searched for.
const cardMatchesSQL = `
    ts_filter(s.search_vector, '{A}') @@ %[1]s,
    CASE WHEN setweight(to_tsvector('public.app_simple', app_norm(s.alt_title)), 'B') @@ %[1]s
         THEN s.alt_title END,
    CASE WHEN ts_filter(s.search_vector, '{B}') @@ %[1]s THEN ARRAY(
        SELECT p.name FROM (
            SELECT person_id FROM song_credits WHERE song_id = s.id
            UNION
            SELECT rc.person_id FROM recordings r
            JOIN recording_credits rc ON rc.recording_id = r.id WHERE r.song_id = s.id
        ) credits JOIN people p ON p.id = credits.person_id
        WHERE setweight(to_tsvector('public.app_simple', p.normalized_name), 'B') @@ %[1]s
        ORDER BY p.name
    ) END`

// CardGenre omits the description and timestamps from a genre tag.
type CardGenre struct {
	ID   uuid.UUID `json:"id"`
	Name string    `json:"name"`
	Slug string    `json:"slug"`
}

func listingColumns(cards bool) string {
	if cards {
		return "s.id, s.title, s.slug, s.language, s.release_year"
	}
	return songSummaryColumns
}

// Match songByline in web/src/lib/credits.ts. The first recording leads,
// then composers and lyricists, with each name shown only once.
const cardNames = `
 WITH first_recording AS (
   SELECT DISTINCT ON (r.song_id) r.song_id, r.id
   FROM recordings r WHERE r.song_id = ANY($1)
   ORDER BY r.song_id, ` + recordingOrder + `
 ), names AS (
   SELECT r.song_id, rc.person_id, 0 AS priority, rc.position
   FROM first_recording r JOIN recording_credits rc ON rc.recording_id = r.id
   UNION ALL
   SELECT sc.song_id, sc.person_id, CASE WHEN sc.role='composer' THEN 1 ELSE 2 END, sc.position
   FROM song_credits sc WHERE sc.song_id = ANY($1)
 )
 SELECT n.song_id,p.name FROM names n JOIN people p ON p.id=n.person_id
 ORDER BY n.song_id, n.priority, n.position, p.name`

// Remove matches before formatting since a name can contain the separator.
// The caller reuses the names buffer for the next song.
func (c *SongCard) setByline(names []string) {
	c.Byline = strings.Join(names, " · ")
	if len(c.MatchedCredits) == 0 {
		return
	}
	rest := slices.DeleteFunc(names, func(name string) bool {
		return slices.Contains(c.MatchedCredits, name)
	})
	if len(rest) != len(names) {
		c.RemainingByline = new(strings.Join(rest, " · "))
	}
}

// ListSongCards uses the same filter, ordering and total as ListSongs.
func (s *Store) ListSongCards(ctx context.Context, f SongFilter) ([]SongCard, int, error) {
	songs, total, err := s.listSongs(ctx, f, true)
	if err != nil || len(songs) == 0 {
		return nil, total, err
	}
	cards := make([]SongCard, len(songs))
	index := make(map[uuid.UUID]*SongCard, len(songs))
	ids := make([][16]byte, len(songs))
	for i, song := range songs {
		cards[i] = SongCard{
			CardMatch: song.cardMatch,
			ID:        song.ID, Title: song.Title, Slug: song.Slug, Language: song.Language,
			ReleaseYear: song.ReleaseYear, Snippet: song.Snippet, Genres: []CardGenre{},
		}
		index[song.ID] = &cards[i]
		ids[i] = song.ID
	}
	batch := &pgx.Batch{}
	batch.Queue(cardNames, ids).Query(func(rows pgx.Rows) error {
		var last, id uuid.UUID
		var names []string
		var name string
		_, err := pgx.ForEachRow(rows, []any{uuidDest(&id), &name}, func() error {
			if id != last {
				if len(names) > 0 {
					index[last].setByline(names)
				}
				names = names[:0]
				last = id
			}
			if !slices.Contains(names, name) {
				names = append(names, name)
			}
			return nil
		})
		if len(names) > 0 {
			index[last].setByline(names)
		}
		return err
	})
	batch.Queue(genreRowsSQL, ids).Query(func(rows pgx.Rows) error {
		var id uuid.UUID
		var genre CardGenre
		_, err := pgx.ForEachRow(rows, []any{uuidDest(&id), uuidDest(&genre.ID), &genre.Name, &genre.Slug}, func() error {
			index[id].Genres = append(index[id].Genres, genre)
			return nil
		})
		return err
	})
	if err := s.pool.SendBatch(ctx, batch).Close(); err != nil {
		return nil, 0, fmt.Errorf("card details: %w", translateErr(err))
	}
	return cards, total, nil
}
