package store

import (
	"context"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// RelatedSong is a direct link and the strongest reason it matches. No lyrics
// or nested song details are loaded for recommendations.
type RelatedSong struct {
	Slug        string `json:"slug"`
	Title       string `json:"title"`
	Language    string `json:"language"`
	ReleaseYear *int   `json:"release_year"`
	Match       string `json:"match"`
	Name        string `json:"name"`
}

// RelatedSongs counts each shared person in their strongest common role.
// All genre matches share a NULL person key, so genre contributes at most one
// point. The same deduplication handles performers on multiple recordings.
func (s *Store) RelatedSongs(ctx context.Context, id uuid.UUID) ([]RelatedSong, error) {
	return queryAll(ctx, s, "related songs", `
 WITH matches AS (
   SELECT other.song_id, other.person_id, p.name, other.role::text AS kind,
          CASE other.role WHEN 'composer' THEN 5 ELSE 3 END AS points
   FROM song_credits src
   JOIN song_credits other USING (person_id, role)
   JOIN people p ON p.id=other.person_id
   WHERE src.song_id=$1 AND other.song_id<>$1
   UNION ALL
   SELECT r.song_id, rc.person_id, p.name, 'performer', 4
   FROM recording_credits rc
   JOIN recordings r ON r.id=rc.recording_id
   JOIN people p ON p.id=rc.person_id
   WHERE r.song_id<>$1 AND rc.person_id IN (
     SELECT c.person_id FROM recording_credits c
     JOIN recordings original ON original.id=c.recording_id
     WHERE original.song_id=$1
   )
   UNION ALL
   SELECT other.song_id, NULL::uuid, g.name, 'genre', 1
   FROM song_genres src
   JOIN song_genres other USING (genre_id)
   JOIN genres g ON g.id=other.genre_id
   WHERE src.song_id=$1 AND other.song_id<>$1
 ), strongest AS (
   SELECT DISTINCT ON (song_id, person_id) song_id, kind, name, points
   FROM matches ORDER BY song_id, person_id, points DESC, name
 ), ranked AS (
   SELECT song_id, sum(points) AS score,
          (array_agg(kind ORDER BY points DESC, name))[1] AS kind,
          (array_agg(name ORDER BY points DESC, name))[1] AS name
   FROM strongest GROUP BY song_id
 )
 SELECT s.slug, s.title, s.language, s.release_year, ranked.kind, ranked.name
 FROM ranked JOIN songs s ON s.id=ranked.song_id
 JOIN songs original ON original.id=$1
 ORDER BY ranked.score DESC, abs(s.release_year-original.release_year) NULLS LAST,
          app_norm(s.title) COLLATE "C", s.id
 LIMIT 6`, func(row pgx.Row, r *RelatedSong) error {
		return row.Scan(&r.Slug, &r.Title, &r.Language, &r.ReleaseYear, &r.Match, &r.Name)
	}, id)
}
