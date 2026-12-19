package store

import (
	"context"
	"fmt"
	"strings"
	"unicode"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"golang.org/x/text/runes"
	"golang.org/x/text/transform"
	"golang.org/x/text/unicode/norm"
)

// genreColumns is the projection for every genre read and write, song count
// included. Qualified with `g.`, so writes alias their target table.
const genreColumns = `g.id, g.name, g.slug, g.created_at, g.updated_at,
	(SELECT count(*) FROM song_genres sg WHERE sg.genre_id = g.id)`

// scanGenre reads the genreColumns projection in order.
func scanGenre(row pgx.Row, g *Genre) error {
	return row.Scan(&g.ID, &g.Name, &g.Slug, &g.CreatedAt, &g.UpdatedAt, &g.SongCount)
}

// ListGenres returns every genre with its song count, unpaginated.
func (s *Store) ListGenres(ctx context.Context) ([]Genre, error) {
	return queryAll(ctx, s, "genre", `
		SELECT `+genreColumns+`
		FROM genres g
		ORDER BY g.name`, scanGenre)
}

// CreateGenre adds a genre, deriving its slug from the name.
func (s *Store) CreateGenre(ctx context.Context, name string) (*Genre, error) {
	name, err := requireName("genre", name)
	if err != nil {
		return nil, err
	}
	slug := Slugify(name)
	if slug == "" {
		return nil, fmt.Errorf("%w: genre name %q does not yield a usable slug", ErrInvalid, name)
	}

	var g Genre
	err = scanGenre(s.pool.QueryRow(ctx, `
		INSERT INTO genres AS g (name, slug) VALUES ($1, $2)
		RETURNING `+genreColumns, name, slug), &g)
	if err != nil {
		return nil, fmt.Errorf("create genre: %w", translateErr(err))
	}
	return &g, nil
}

// UpdateGenre renames a genre, leaving the slug alone so existing links and
// bookmarked filter URLs keep working.
func (s *Store) UpdateGenre(ctx context.Context, id uuid.UUID, name string) (*Genre, error) {
	name, err := requireName("genre", name)
	if err != nil {
		return nil, err
	}

	var g Genre
	err = scanGenre(s.pool.QueryRow(ctx, `
		UPDATE genres AS g SET name = $2 WHERE g.id = $1
		RETURNING `+genreColumns, id, name), &g)
	if err != nil {
		return nil, translateErr(err)
	}
	return &g, nil
}

// DeleteGenre removes a genre; its song associations cascade away.
func (s *Store) DeleteGenre(ctx context.Context, id uuid.UUID) error {
	return s.execExpectingRow(ctx, "delete genre", `DELETE FROM genres WHERE id = $1`, id)
}

// greekToLatin transliterates Greek, roughly per ISO 843. Without it a Greek
// name stays non-ASCII after stripping marks and slugifies to "".
var greekToLatin = map[rune]string{
	'α': "a", 'β': "v", 'γ': "g", 'δ': "d", 'ε': "e", 'ζ': "z", 'η': "i",
	'θ': "th", 'ι': "i", 'κ': "k", 'λ': "l", 'μ': "m", 'ν': "n", 'ξ': "x",
	'ο': "o", 'π': "p", 'ρ': "r", 'σ': "s", 'ς': "s", 'τ': "t", 'υ': "y",
	'φ': "f", 'χ': "ch", 'ψ': "ps", 'ω': "o",
}

// Slugify converts a display name into a URL-safe slug matching the schema's
// `^[a-z0-9]+(-[a-z0-9]+)*$` constraint. Returns "" when nothing usable
// remains; callers must handle that. Mirrored by app_slugify (SQL).
func Slugify(name string) string {
	// Strip combining marks first, so the Greek map only needs unaccented
	// letters.
	stripMarks := transform.Chain(norm.NFD, runes.Remove(runes.In(unicode.Mn)), norm.NFC)
	folded, _, err := transform.String(stripMarks, name)
	if err != nil {
		folded = name
	}

	var b strings.Builder
	lastWasDash := true // a leading dash is never valid
	for _, r := range strings.ToLower(folded) {
		switch {
		case (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9'):
			b.WriteRune(r)
			lastWasDash = false
		default:
			if latin, ok := greekToLatin[r]; ok {
				b.WriteString(latin)
				lastWasDash = false
				continue
			}
			if !lastWasDash {
				b.WriteRune('-')
				lastWasDash = true
			}
		}
	}
	return strings.Trim(b.String(), "-")
}

// GenreArtist counts songs in this genre, not the person's full catalog.
type GenreArtist struct {
	ID        uuid.UUID `json:"id"`
	Name      string    `json:"name"`
	Slug      string    `json:"slug"`
	SongCount int       `json:"song_count"`
}

// GenreArtists ranks people across the whole genre. UNION counts someone who
// both wrote and performed a song just once, even across several recordings.
func (s *Store) GenreArtists(ctx context.Context, slug string) ([]GenreArtist, error) {
	return queryAll(ctx, s, "genre artists", `
 WITH tracks AS (
 SELECT sg.song_id FROM song_genres sg JOIN genres g ON g.id=sg.genre_id WHERE g.slug=$1
 ), credited AS (
 SELECT t.song_id,sc.person_id FROM tracks t JOIN song_credits sc USING(song_id)
 UNION
 SELECT t.song_id,rc.person_id FROM tracks t JOIN recordings r USING(song_id)
 JOIN recording_credits rc ON rc.recording_id=r.id
 )
 SELECT p.id,p.name,p.slug,count(*) FROM credited c JOIN people p ON p.id=c.person_id
 GROUP BY p.id ORDER BY count(*) DESC,p.name,p.id LIMIT 6`,
		func(row pgx.Row, a *GenreArtist) error { return row.Scan(&a.ID, &a.Name, &a.Slug, &a.SongCount) }, slug)
}

// GenreDescription keeps long introductions out of the unpaginated directory.
func (s *Store) GenreDescription(ctx context.Context, id uuid.UUID) (string, error) {
	var description string
	err := s.pool.QueryRow(ctx, "SELECT description FROM genres WHERE id=$1", id).Scan(&description)
	if err != nil {
		return "", translateErr(err)
	}
	return description, nil
}

// SetGenreDescription updates the public introduction to a genre.
func (s *Store) SetGenreDescription(ctx context.Context, id uuid.UUID, description string) error {
	return s.execExpectingRow(ctx, "update genre description", `UPDATE genres SET description=$2 WHERE id=$1`, id, description)
}
