package store

import (
	"context"
	"fmt"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// PersonFilter narrows a people listing.
type PersonFilter struct {
	Query string
	Role  CreditRole // restrict to people credited in this capacity
	// Performs restricts to people who performed on a recording; performing is
	// not a credit role.
	Performs bool
	Limit    int
	Offset   int
}

// creditedSongIDs starts at the person's credits. UNION counts a song once
// even when the writer also performed it on several recordings. The argument
// is a SQL placeholder or a column reference, never a request value.
func creditedSongIDs(person string) string {
	return fmt.Sprintf(`
		SELECT sc.song_id FROM song_credits sc WHERE sc.person_id = %[1]s
		UNION
		SELECT r.song_id FROM recording_credits rc
		JOIN recordings r ON r.id = rc.recording_id
		WHERE rc.person_id = %[1]s`, person)
}

var personColumns = `p.id, p.slug, p.name, p.created_at, p.updated_at,
	(SELECT count(*) FROM (` + creditedSongIDs("p.id") + `) AS credited)`

// scanPerson reads the personColumns projection in order.
func scanPerson(row pgx.Row, p *Person) error {
	return row.Scan(personFields(p)...)
}

func personFields(p *Person) []any {
	return []any{&p.ID, &p.Slug, &p.Name, &p.CreatedAt, &p.UpdatedAt, &p.SongCount}
}

// Keep long biographies out of autocomplete and people listings.
var profileColumns = personColumns + `, p.bio, p.nicknames, p.birth_date, p.death_date, p.photo_updated_at`

func scanProfile(row pgx.Row, p *Person) error {
	return row.Scan(append(personFields(p), &p.Bio, &p.Nicknames, &p.BirthDate, &p.DeathDate, &p.PhotoUpdatedAt)...)
}

// ListPeople returns people matching the filter, with the number of songs each
// is on. Search is trigram-based, to tolerate misspelled or transliterated
// names in the editor's autocomplete.
func (s *Store) ListPeople(ctx context.Context, f PersonFilter) ([]Person, int, error) {
	f.Limit = clampLimit(f.Limit)

	a := &args{}
	conds := []string{"TRUE"}
	order := "p.name ASC, p.id ASC"

	if q := strings.TrimSpace(f.Query); q != "" {
		p := a.next(q)
		// The prefix arm needs escaped wildcards; the trigram arm and ranking
		// need the query verbatim.
		prefix := a.next(escapeLike(q))
		// Prefix match OR trigram similarity: prefix keeps typing responsive,
		// similarity catches spelling drift once enough has been typed.
		conds = append(conds, fmt.Sprintf(
			"(p.normalized_name LIKE app_norm(%[2]s) || '%%' ESCAPE '%[3]s' "+
				"OR p.normalized_name %% app_norm(%[1]s))", p, prefix, likeEscape))
		order = fmt.Sprintf("similarity(p.normalized_name, app_norm(%s)) DESC, p.name ASC, p.id ASC", p)
	}
	// Keep song_count as the overall total for existing API clients.
	roleCount := "0"
	if f.Role != "" {
		role := a.next(string(f.Role))
		roleCount = "(SELECT count(DISTINCT sc.song_id) FROM song_credits sc WHERE sc.person_id=p.id AND sc.role=" + role + ")"
		conds = append(conds, fmt.Sprintf(
			"EXISTS (SELECT 1 FROM song_credits sc WHERE sc.person_id = p.id AND sc.role = %s)",
			role))
	}
	if f.Performs {
		conds = append(conds, personPerforms)
		roleCount = `(SELECT count(DISTINCT r.song_id) FROM recording_credits rc
 JOIN recordings r ON r.id=rc.recording_id WHERE rc.person_id=p.id)`
	}
	where := strings.Join(conds, " AND ")

	// Count before the page query: the limit/offset placeholders below append
	// to a.values, which the count statement must not bind.
	total, err := s.count(ctx, "count people", "SELECT count(*) FROM people p WHERE "+where, a.values...)
	if err != nil {
		return nil, 0, err
	}

	query := fmt.Sprintf(`
		SELECT %s, %s
		FROM people p
		WHERE %s
		ORDER BY %s
		LIMIT %s OFFSET %s`, personColumns, roleCount, where, order, a.next(f.Limit), a.next(f.Offset))

	people, err := queryAll(ctx, s, "people", query, func(row pgx.Row, p *Person) error {
		return row.Scan(&p.ID, &p.Slug, &p.Name, &p.CreatedAt, &p.UpdatedAt, &p.SongCount, &p.RoleSongCount)
	}, a.values...)
	return people, total, err
}

// personPerforms holds for a person on a recording. Performing is not a
// credit role, so it is a table of its own.
const personPerforms = `EXISTS (SELECT 1 FROM recording_credits rc WHERE rc.person_id = p.id)`

// personOnASong holds for a person on at least one song, as a writer or a
// performer: the same two tables personColumns counts.
const personOnASong = `(EXISTS (SELECT 1 FROM song_credits sc WHERE sc.person_id = p.id) OR ` +
	personPerforms + `)`

// CreditedPeople returns a page of the ids of people on at least one song, for
// the sitemap, plus how many there are. Ordered as PublicLists is, and with
// the same limit: a person credited mid-walk slots in at their creation date.
func (s *Store) CreditedPeople(ctx context.Context, limit, offset int) ([]CreditedPerson, int, error) {
	total, err := s.count(ctx, "count credited people", `SELECT count(*) FROM people p WHERE `+personOnASong)
	if err != nil || total == 0 {
		return nil, total, err
	}
	people, err := queryAll(ctx, s, "credited people", `
		SELECT p.id, p.slug
		FROM people p
		WHERE `+personOnASong+`
		ORDER BY p.created_at ASC, p.id ASC
		LIMIT $1 OFFSET $2`, func(row pgx.Row, p *CreditedPerson) error {
		return row.Scan(&p.ID, &p.Slug)
	}, limit, offset)
	return people, total, err
}

// GetPerson loads one person.
func (s *Store) GetPerson(ctx context.Context, id uuid.UUID) (*Person, error) {
	var p Person
	query := "SELECT " + profileColumns + " FROM people p WHERE p.id = $1"
	if err := scanProfile(s.pool.QueryRow(ctx, query, id), &p); err != nil {
		return nil, translateErr(err)
	}
	return &p, nil
}

// GetPersonBySlug resolves the permanent public artist address.
func (s *Store) GetPersonBySlug(ctx context.Context, slug string) (*Person, error) {
	var p Person
	query := "SELECT " + profileColumns + " FROM people p WHERE p.slug = $1"
	if err := scanProfile(s.pool.QueryRow(ctx, query, slug), &p); err != nil {
		return nil, translateErr(err)
	}
	return &p, nil
}

// UpsertPerson returns the person with this name, creating them if new.
// Matching is on the normalized name, so typed names converge on one record.
func (s *Store) UpsertPerson(ctx context.Context, name string) (*Person, error) {
	name, err := requireName("person", name)
	if err != nil {
		return nil, err
	}

	var p Person
	// DO UPDATE, not DO NOTHING, which returns no row on conflict. Aliased to
	// `p` for personColumns, so the SET clause must say `p.name`.
	err = scanPerson(s.pool.QueryRow(ctx, `
		INSERT INTO people AS p (name) VALUES ($1)
		ON CONFLICT (normalized_name) DO UPDATE SET name = p.name
		RETURNING `+personColumns, name), &p)
	if err != nil {
		return nil, fmt.Errorf("upsert person: %w", translateErr(err))
	}
	return &p, nil
}

// UpdatePerson renames a person. The rename cascades into every affected song's
// search vector via trigger.
func (s *Store) UpdatePerson(ctx context.Context, id uuid.UUID, name string) (*Person, error) {
	name, err := requireName("person", name)
	if err != nil {
		return nil, err
	}

	var p Person
	err = scanPerson(s.pool.QueryRow(ctx, `
		UPDATE people AS p SET name = $2 WHERE p.id = $1
		RETURNING `+personColumns, id, name), &p)
	if err != nil {
		return nil, translateErr(err)
	}
	return &p, nil
}

// DeletePerson removes a person. References to people are ON DELETE RESTRICT,
// so this returns ErrInUse (via execExpectingRow) while they are credited or
// performing.
func (s *Store) DeletePerson(ctx context.Context, id uuid.UUID) error {
	return s.execExpectingRow(ctx, "delete person", `DELETE FROM people WHERE id = $1`, id)
}

// inlinePeople inserts new names in normalized order so concurrent songs
// naming the same people in different orders acquire unique keys consistently.
// A separate SELECT sees the winner of any concurrent insert without updating
// that person's spelling or timestamp.
func inlinePeople(ctx context.Context, tx pgx.Tx, in SongInput) (map[string]uuid.UUID, error) {
	names := make([]string, 0, len(in.Credits))
	for _, c := range in.Credits {
		if c.PersonID == uuid.Nil && c.Name != "" {
			names = append(names, c.Name)
		}
	}
	for _, r := range in.Recordings {
		for _, p := range r.Performers {
			if p.PersonID == uuid.Nil && p.Name != "" {
				names = append(names, p.Name)
			}
		}
	}
	if len(names) == 0 {
		return map[string]uuid.UUID{}, nil
	}
	_, err := tx.Exec(ctx, `INSERT INTO people(name)
		SELECT name FROM unnest($1::text[]) WITH ORDINALITY AS input(name, pos)
		ORDER BY app_norm(name), pos ON CONFLICT (normalized_name) DO NOTHING`, names)
	if err != nil {
		return nil, fmt.Errorf("insert song people: %w", translateErr(err))
	}
	rows, err := tx.Query(ctx, `SELECT input.name, p.id
		FROM unnest($1::text[]) AS input(name)
		JOIN people p ON p.normalized_name = app_norm(input.name)`, names)
	if err != nil {
		return nil, fmt.Errorf("read song people: %w", translateErr(err))
	}
	defer rows.Close()
	ids := make(map[string]uuid.UUID, len(names))
	for rows.Next() {
		var name string
		var id uuid.UUID
		if err := rows.Scan(&name, &id); err != nil {
			return nil, err
		}
		ids[name] = id
	}
	return ids, rows.Err()
}

// UpdateArtistProfile commits the text and optional photo together. A nil photo
// keeps the existing one, an empty slice clears it.
func (s *Store) UpdateArtistProfile(ctx context.Context, id uuid.UUID, profile ArtistProfile, photo []byte) (*Person, error) {
	var p Person
	row := s.pool.QueryRow(ctx, `
		UPDATE people AS p
		SET bio = $2, nicknames = COALESCE($3, '{}'::text[]), birth_date = $4, death_date = $5,
		    photo = CASE WHEN $6::bytea IS NULL THEN photo ELSE NULLIF($6, ''::bytea) END,
		    photo_updated_at = CASE
		        WHEN $6::bytea IS NULL THEN photo_updated_at
		        WHEN length($6) = 0 THEN NULL
		        ELSE now()
		    END
		WHERE p.id = $1
		RETURNING `+profileColumns, id, profile.Bio, profile.Nicknames, profile.BirthDate, profile.DeathDate, photo)
	if err := scanProfile(row, &p); err != nil {
		return nil, translateErr(err)
	}
	return &p, nil
}

// ArtistPhoto returns the public JPEG and its version for cache validation.
func (s *Store) ArtistPhoto(ctx context.Context, id uuid.UUID) (*Avatar, error) {
	a := Avatar{ContentType: "image/jpeg"}
	err := s.pool.QueryRow(ctx, `SELECT photo,photo_updated_at FROM people WHERE id=$1 AND photo IS NOT NULL`, id).Scan(&a.Image, &a.UpdatedAt)
	if err != nil {
		return nil, translateErr(err)
	}
	return &a, nil
}
