package store

import (
	"context"
	"fmt"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"golang.org/x/text/unicode/norm"
)

type PersonFilter struct {
	Query    string
	Role     CreditRole
	Performs bool
	Limit    int
	Offset   int
}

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

func scanPerson(row pgx.Row, p *Person) error {
	return row.Scan(personFields(p)...)
}

func personFields(p *Person) []any {
	return []any{&p.ID, &p.Slug, &p.Name, &p.CreatedAt, &p.UpdatedAt, &p.SongCount}
}

var profileColumns = personColumns + `, p.bio, p.nicknames, p.birth_date, p.death_date, p.photo_updated_at`

func scanProfile(row pgx.Row, p *Person) error {
	return row.Scan(append(personFields(p), &p.Bio, &p.Nicknames, &p.BirthDate, &p.DeathDate, &p.PhotoUpdatedAt)...)
}

func personWords(q string) []string {
	return strings.FieldsFunc(q, func(r rune) bool {
		return !unicode.IsLetter(r) && !unicode.IsDigit(r)
	})
}

func personPrefixes(a *args, words []string) string {
	var guard string
	for _, word := range words {
		word = strings.TrimRight(word, "ςσΣ")
		if len(word) > len(guard) {
			guard = word
		}
	}
	part := "(SELECT app_norm(" + a.next(guard) + "))"
	terms := a.tsquery(BuildTSQuery(strings.Join(words, " ")))
	return fmt.Sprintf(`(
		(strpos(p.normalized_name, %[1]s) > 0 AND
			to_tsvector('public.app_simple', regexp_replace(p.normalized_name, '[^[:alnum:]]+', ' ', 'g')) @@ %[2]s)
		OR (strpos(p.slug, %[1]s) > 0 AND to_tsvector('simple', replace(p.slug, '-', ' ')) @@ %[2]s)
		OR (cardinality(p.nicknames) > 0 AND EXISTS (
			SELECT FROM unnest(p.nicknames) AS n
			WHERE to_tsvector('public.app_simple', regexp_replace(normalize(n, NFC), '[^[:alnum:]]+', ' ', 'g')) @@ %[2]s
		))
	)`, part, terms)
}

type ArtistMatch struct {
	ID        uuid.UUID `json:"id"`
	Name      string    `json:"name"`
	Slug      string    `json:"slug"`
	SongCount int       `json:"song_count"`
}

func (s *Store) MatchingArtist(ctx context.Context, query string) (*ArtistMatch, error) {
	q := norm.NFC.String(strings.TrimSpace(query))
	words := personWords(q)
	if len(words) == 0 || len(words) > 6 || !strings.ContainsFunc(q, unicode.IsLetter) ||
		utf8.RuneCountInString(strings.Join(words, "")) < 3 {
		return nil, nil
	}
	a := &args{}
	match := personPrefixes(a, words)
	type candidate struct {
		ArtistMatch
		exact bool
	}
	rows, err := queryAll(ctx, s, "matching artist", `
		SELECT p.id, p.name, p.slug, credits.total, p.exact
		FROM (
			SELECT id, name, slug,
				replace(normalized_name, 'ς', 'σ') = (SELECT replace(app_norm(`+a.next(q)+`), 'ς', 'σ')) AS exact
			FROM people p WHERE `+match+`
			ORDER BY exact DESC
		) p
		CROSS JOIN LATERAL (
			SELECT count(*) AS total FROM (`+creditedSongIDs("p.id")+`) AS credited
		) credits
		WHERE credits.total > 0
		ORDER BY p.exact DESC LIMIT 2`, func(row pgx.Row, c *candidate) error {
		return row.Scan(&c.ID, &c.Name, &c.Slug, &c.SongCount, &c.exact)
	}, a.values...)
	if err != nil || len(rows) == 0 || (len(rows) > 1 && (!rows[0].exact || rows[1].exact)) {
		return nil, err
	}
	return &rows[0].ArtistMatch, nil
}

func (s *Store) ListPeople(ctx context.Context, f PersonFilter) ([]Person, int, error) {
	f.Limit = clampLimit(f.Limit)

	a := &args{}
	conds := []string{"TRUE"}
	order := "p.name ASC, p.id ASC"

	if q := strings.TrimSpace(f.Query); q != "" {
		q = norm.NFC.String(q)
		p := "app_norm(" + a.next(q) + ")"
		match := "starts_with(p.normalized_name, " + p + ")"
		if words := personWords(q); len(words) > 0 && len(words) <= 12 {
			match = "(" + match + " OR " + personPrefixes(a, words) + ")"
		}
		conds = append(conds, "("+match+" OR p.normalized_name % "+p+")")
		order = "p.normalized_name = " + p + " DESC, " + match + " DESC, similarity(p.normalized_name, " + p + ") DESC, " + order
	}
	roleCount, scope := personScope(a, f)
	conds = append(conds, scope...)
	where := strings.Join(conds, " AND ")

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

const personPerforms = `EXISTS (SELECT 1 FROM recording_credits rc WHERE rc.person_id = p.id)`

const personOnASong = `(EXISTS (SELECT 1 FROM song_credits sc WHERE sc.person_id = p.id) OR ` +
	personPerforms + `)`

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

func (s *Store) GetPerson(ctx context.Context, id uuid.UUID) (*Person, error) {
	var p Person
	query := "SELECT " + profileColumns + " FROM people p WHERE p.id = $1"
	if err := scanProfile(s.pool.QueryRow(ctx, query, id), &p); err != nil {
		return nil, translateErr(err)
	}
	return &p, nil
}

func (s *Store) GetPersonBySlug(ctx context.Context, slug string) (*Person, error) {
	var p Person
	query := "SELECT " + profileColumns + " FROM people p WHERE p.slug = $1"
	if err := scanProfile(s.pool.QueryRow(ctx, query, slug), &p); err != nil {
		return nil, translateErr(err)
	}
	return &p, nil
}

func (s *Store) UpsertPerson(ctx context.Context, name string) (*Person, error) {
	name, err := requireName("person", name)
	if err != nil {
		return nil, err
	}

	var p Person
	err = scanPerson(s.pool.QueryRow(ctx, `
		INSERT INTO people AS p (name) VALUES ($1)
		ON CONFLICT (normalized_name) DO UPDATE SET name = p.name
		RETURNING `+personColumns, name), &p)
	if err != nil {
		return nil, fmt.Errorf("upsert person: %w", translateErr(err))
	}
	return &p, nil
}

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

func (s *Store) DeletePerson(ctx context.Context, id uuid.UUID) error {
	return s.execExpectingRow(ctx, "delete person", `DELETE FROM people WHERE id = $1`, id)
}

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

func (s *Store) ArtistPhoto(ctx context.Context, id uuid.UUID) (*Avatar, error) {
	a := Avatar{ContentType: "image/jpeg"}
	err := s.pool.QueryRow(ctx, `SELECT photo,photo_updated_at FROM people WHERE id=$1 AND photo IS NOT NULL`, id).Scan(&a.Image, &a.UpdatedAt)
	if err != nil {
		return nil, translateErr(err)
	}
	return &a, nil
}

func personScope(a *args, f PersonFilter) (string, []string) {
	roleCount := "0"
	var conds []string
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

	return roleCount, conds
}

type DirectoryLetter struct {
	Letter string `json:"letter"`
	Count  int    `json:"count"`
}

func (s *Store) PeopleDirectory(ctx context.Context, f PersonFilter) ([]Person, []DirectoryLetter, error) {
	a := &args{}
	roleCount, conds := personScope(a, f)
	if len(conds) == 0 {
		conds = []string{personOnASong}
	}
	query := `
 WITH eligible AS MATERIALIZED (
   SELECT p.id,p.normalized_name COLLATE "el-x-icu" AS sort_name,
     coalesce(upper(substring(normalize(p.name, NFD) COLLATE "el-x-icu" FROM '[[:alpha:]]')), '#') COLLATE "el-x-icu" AS letter
   FROM people p WHERE ` + strings.Join(conds, " AND ") + `
 ), alphabet AS (
   SELECT letter,count(*) AS count FROM eligible GROUP BY letter
 ), page AS (
   SELECT * FROM eligible ORDER BY letter,sort_name,id
   LIMIT ` + a.next(f.Limit) + ` OFFSET ` + a.next(f.Offset) + `
 ), entries AS (
   SELECT e.letter,e.sort_name,p.id,p.slug,p.name,p.created_at,p.updated_at,
      (SELECT count(*) FROM (` + creditedSongIDs("p.id") + `) AS credited) AS song_count,
      ` + roleCount + ` AS role_song_count
   FROM page e JOIN people p ON p.id=e.id
 )
 SELECT coalesce((SELECT jsonb_agg(entries ORDER BY letter,sort_name,id) FROM entries),'[]'),
        coalesce((SELECT jsonb_agg(alphabet ORDER BY letter) FROM alphabet),'[]')`
	var people []Person
	var letters []DirectoryLetter
	err := s.pool.QueryRow(ctx, query, a.values...).Scan(&people, &letters)
	return people, letters, err
}
