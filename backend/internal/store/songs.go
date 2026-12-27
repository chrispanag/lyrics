package store

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// SongSort selects the ordering of a song listing.
type SongSort string

// The orderings a song listing accepts.
const (
	SortRelevance SongSort = "relevance"
	SortTitle     SongSort = "title"
	SortNewest    SongSort = "newest"
	SortOldest    SongSort = "oldest"
	// SortPopularity orders by song_popularity.score, then title. A song with
	// no tally yet sorts as zero.
	SortPopularity SongSort = "popularity"
)

// SongFilter describes a song listing request. A zero value lists everything,
// newest first.
type SongFilter struct {
	Query string
	// PersonID matches anyone credited on the work or performing on one of its
	// recordings. Song pages link every name to it, so both tables are asked.
	PersonID *uuid.UUID
	// PerformerID matches someone who performed one of the recordings.
	PerformerID *uuid.UUID
	ComposerID  *uuid.UUID
	LyricistID  *uuid.UUID
	GenreID     *uuid.UUID
	GenreSlug   string
	Language    string
	YearFrom    *int
	YearTo      *int
	CreatedBy   *uuid.UUID
	Sort        SongSort
	Limit       int
	Offset      int
}

// songSummaryColumns is the projection every song read starts from: everything
// but the body, which no listing renders.
const songSummaryColumns = `s.id, s.title, s.slug, s.alt_title, s.language, s.youtube_url,
	s.youtube_video_id, s.release_year, s.notes, s.created_by, s.updated_by,
	s.created_at, s.updated_at`

// songColumns is the full read: the summary with the body appended, mirroring
// how songScanDest extends songSummaryScanDest.
const songColumns = songSummaryColumns + `, s.lyrics`

// pgx handles [16]byte and [][16]byte as native UUIDs. For non-null IDs
// this avoids a database/sql string conversion for every scan and bind.
func uuidDest(id *uuid.UUID) *[16]byte { return (*[16]byte)(id) }

// songSummaryScanDest returns scan targets in songSummaryColumns order, and
// songScanDest appends the body as the projection does. A mismatch compiles and
// silently lands values in the wrong fields.
func songSummaryScanDest(s *Song) []any {
	return []any{
		uuidDest(&s.ID), &s.Title, &s.Slug, &s.AltTitle, &s.Language, &s.YouTubeURL,
		&s.YouTubeVideoID, &s.ReleaseYear, &s.Notes, &s.CreatedBy, &s.UpdatedBy,
		&s.CreatedAt, &s.UpdatedAt,
	}
}

func songScanDest(s *Song) []any {
	return append(songSummaryScanDest(s), &s.Lyrics)
}

// scanSong reads the songColumns projection in order.
func scanSong(row pgx.Row, s *Song) error {
	return row.Scan(songScanDest(s)...)
}

// buildSongFilters renders the WHERE clauses shared by list, search and count.
// Membership predicates keep multiple credits from multiplying songs.
func buildSongFilters(f SongFilter, a *args) []string {
	var conds []string

	creditFilter := func(id *uuid.UUID, role CreditRole) {
		if id == nil {
			return
		}
		conds = append(conds, fmt.Sprintf(
			`EXISTS (SELECT 1 FROM song_credits sc WHERE sc.song_id = s.id AND sc.person_id = %s AND sc.role = %s)`,
			a.next(*id), a.next(string(role))))
	}

	if f.PersonID != nil {
		conds = append(conds, "s.id IN ("+creditedSongIDs(a.next(*f.PersonID))+")")
	}
	if f.PerformerID != nil {
		conds = append(conds, fmt.Sprintf(
			`EXISTS (SELECT 1 FROM recordings r
			         JOIN recording_credits rc ON rc.recording_id = r.id
			         WHERE r.song_id = s.id AND rc.person_id = %s)`,
			a.next(*f.PerformerID)))
	}
	creditFilter(f.ComposerID, CreditComposer)
	creditFilter(f.LyricistID, CreditLyricist)

	switch {
	case f.GenreID != nil:
		conds = append(conds, fmt.Sprintf(
			`EXISTS (SELECT 1 FROM song_genres sg WHERE sg.song_id = s.id AND sg.genre_id = %s)`,
			a.next(*f.GenreID)))
	case f.GenreSlug != "":
		conds = append(conds, fmt.Sprintf(
			`EXISTS (SELECT 1 FROM song_genres sg JOIN genres g ON g.id = sg.genre_id
			         WHERE sg.song_id = s.id AND g.slug = %s)`,
			a.next(f.GenreSlug)))
	}

	if f.Language != "" {
		conds = append(conds, "s.language = "+a.next(f.Language))
	}
	if f.YearFrom != nil {
		conds = append(conds, "s.release_year >= "+a.next(*f.YearFrom))
	}
	if f.YearTo != nil {
		conds = append(conds, "s.release_year <= "+a.next(*f.YearTo))
	}
	if f.CreatedBy != nil {
		conds = append(conds, "s.created_by = "+a.next(*f.CreatedBy))
	}
	return conds
}

// Valid reports whether the sort is one this package implements. An empty sort
// is valid and means "the default for this mode".
func (s SongSort) Valid() bool {
	switch s {
	case "", SortRelevance, SortTitle, SortNewest, SortOldest, SortPopularity:
		return true
	default:
		return false
	}
}

// ordering is the FROM-join and the ORDER BY for a browse. The join is empty
// unless the ordering reads song_popularity; the two have to stay together or
// the ORDER BY names a relation the query never joined.
func ordering(sort SongSort) (join, order string) {
	switch sort {
	case SortTitle:
		return "", "s.normalized_title ASC, s.id ASC"
	case SortOldest:
		return "", "s.created_at ASC, s.id ASC"
	case SortPopularity:
		// Title, then id, so a tie is a total order and pages cannot overlap.
		return "LEFT JOIN song_popularity pop ON pop.song_id = s.id",
			"COALESCE(pop.score, 0) DESC, s.normalized_title ASC, s.id ASC"
	default:
		return "", "s.created_at DESC, s.id ASC"
	}
}

// searchOrderClause is ordering for relevance mode, over the `scored`/`hits`
// CTE columns. The prefix lets one ordering be written in the CTE that applies
// LIMIT and on the outer join; the two must agree.
func searchOrderClause(sort SongSort, prefix string) string {
	col := func(name string) string { return prefix + name }
	switch sort {
	case SortTitle:
		return col("sort_title") + " ASC, " + col("id") + " ASC"
	case SortNewest:
		return col("created_at") + " DESC, " + col("id") + " ASC"
	case SortOldest:
		return col("created_at") + " ASC, " + col("id") + " ASC"
	case SortPopularity:
		// Same tie-break as ordering: title, then id.
		return col("popularity") + " DESC, " + col("sort_title") + " ASC, " + col("id") + " ASC"
	default:
		return col("exact_title") + " DESC, " + col("score") + " DESC, " + col("sort_title") + " ASC, " + col("id") + " ASC"
	}
}

// ListSongs returns a page of songs plus the total matching count.
//
// A non-empty Query switches to relevance mode, which additionally computes a
// blended score and a highlighted lyrics snippet.
func (s *Store) ListSongs(ctx context.Context, f SongFilter) ([]Song, int, error) {
	return s.listSongs(ctx, f, false)
}

func (s *Store) listSongs(ctx context.Context, f SongFilter, cards bool) ([]Song, int, error) {
	f.Limit = clampLimit(f.Limit)
	if strings.TrimSpace(f.Query) != "" {
		return s.searchSongs(ctx, f, cards)
	}
	return s.browseSongs(ctx, f, cards)
}

// browseSongs handles the no-query case: plain filtering and ordering.
func (s *Store) browseSongs(ctx context.Context, f SongFilter, cards bool) ([]Song, int, error) {
	a := &args{}
	conds := buildSongFilters(f, a)
	where := "TRUE"
	if len(conds) > 0 {
		where = strings.Join(conds, " AND ")
	}

	// With just one membership filter the foreign keys guarantee that every
	// referenced song exists. Avoid visiting the entire songs table to count it.
	var total int
	var err error
	switch {
	case len(conds) == 0:
		total, err = s.count(ctx, "count catalog songs", "SELECT total FROM catalog_song_count")
	case len(conds) == 1 && f.PersonID != nil:
		total, err = s.count(ctx, "count artist songs",
			"SELECT count(*) FROM ("+creditedSongIDs("$1")+") AS credited", *f.PersonID)
	case len(conds) == 1 && f.GenreID != nil:
		total, err = s.count(ctx, "count genre songs",
			"SELECT count(*) FROM song_genres WHERE genre_id = $1", *f.GenreID)
	case len(conds) == 1 && f.GenreSlug != "":
		total, err = s.count(ctx, "count genre songs",
			"SELECT count(*) FROM song_genres WHERE genre_id = (SELECT id FROM genres WHERE slug = $1)", f.GenreSlug)
	default:
		total, err = s.countSongs(ctx, where, a.values)
	}
	if err != nil {
		return nil, 0, err
	}
	if total == 0 {
		return nil, 0, nil
	}

	join, order := ordering(f.Sort)
	query := fmt.Sprintf(`
		SELECT %s
		FROM songs s
		%s
		WHERE %s
		ORDER BY %s
		LIMIT %s OFFSET %s`,
		listingColumns(cards), join, where, order, a.next(f.Limit), a.next(f.Offset))

	songs, err := s.collectSongs(ctx, query, a.values, songPage{cards: cards, size: min(f.Limit, total)})
	if err != nil {
		return nil, 0, err
	}
	return songs, total, nil
}

// Rank complete and partial matches together before pagination. Highlight
// the strongest lyric passage only for songs on the requested page.
func (s *Store) searchSongs(ctx context.Context, f SongFilter, cards bool) ([]Song, int, error) {
	terms, err := s.songQuery(ctx, f.Query)
	if err != nil || terms.match == "" {
		return nil, 0, err
	}
	a := &args{}
	filters := buildSongFilters(f, a)
	tsqParam := a.tsquery(terms.match)
	// A newly eligible typo can otherwise add unrelated songs mid-word.
	// Choose once across the filtered catalog, including earlier pages.
	// Vocabulary entries survive edits, so require a live Greek prefix hit.
	if terms.greekPrefix != "" {
		prefix := a.tsquery(terms.equivalent)
		check := append([]string{"s.search_vector @@ " + a.tsquery(terms.greekPrefix)}, filters...)
		tsqParam = "(SELECT CASE WHEN EXISTS (SELECT FROM songs s WHERE " +
			strings.Join(check, " AND ") + ") THEN " + prefix + " ELSE " + tsqParam + " END)"
	}
	cte, predicate := terms.candidates(a, tsqParam)
	conds := append([]string{predicate}, filters...)
	where := strings.Join(conds, " AND ")

	// Count the matching rows before LIMIT, in the same scan that ranks
	// them. A page beyond the end has no row to carry its total.
	filterArgs := a.values
	phrase := "NULL::tsquery"
	if terms.phrase != "" {
		phrase = a.tsquery(terms.phrase)
	}

	// Only relevance needs scores for the entire result set. Other sorts
	// rank the page after LIMIT, even if the planner considers scoring cheap.
	var extra, join, materialize, pageScore string
	if f.Sort == "" || f.Sort == SortRelevance {
		// Materialize narrow rows so the window count doesn't carry every
		// song's search vector.
		// Cross-field bonuses can outweigh the numeric title bonus.
		// Keep exact titles first even when a query ends in capital sigma.
		extra = ", replace(s.normalized_title, 'ς', 'σ') = (SELECT replace(app_norm(" +
			a.next(terms.raw) + "), 'ς', 'σ')) AS exact_title, " + terms.score(a, tsqParam, phrase) + " AS score"
		materialize = "MATERIALIZED"
		pageScore = "h.score"
	} else {
		// Cards omit scores. Keep the shared scan layout without ranking
		// the page when neither ordering nor the response needs a score.
		pageScore = "NULL::double precision"
		if !cards {
			pageScore = terms.score(a, tsqParam, phrase)
		}
		if f.Sort == SortPopularity {
			join = "LEFT JOIN song_popularity pop ON pop.song_id = s.id"
			extra = ", COALESCE(pop.score, 0) AS popularity"
		}
	}

	// A partial match cannot satisfy the full AND expression. Restrict the
	// headline to the remembered words actually found in the lyrics.
	headline, anyTerm := tsqParam, tsqParam
	if len(terms.clues) >= 2 {
		anyTerm = `(SELECT string_agg(fragment, ' | ')::tsquery FROM clues)`
		headline = `coalesce((
			SELECT string_agg(fragment, ' & ')::tsquery
			FROM clues WHERE ts_filter(s.search_vector, '{D}') @@ expanded
		), ` + tsqParam + ")"
	} else if cards && len(terms.clues) == 0 {
		// Pasted passages skip spelling expansion. Still match each
		// field independently after the full query has selected the song.
		anyTerm = a.tsquery(buildTSQuery(terms.raw, " | "))
		headline = anyTerm
	}
	excerpt := terms.headline(a, tsqParam, phrase, headline, cards)
	if cards {
		// Only parse lyrics for a real lyric hit. The metadata projection
		// also runs after LIMIT, and uses the same spelling alternatives.
		excerpt = "CASE WHEN ts_filter(s.search_vector, '{D}') @@ " + anyTerm +
			" THEN " + excerpt + " END, " + fmt.Sprintf(cardMatchesSQL, anyTerm)
	}
	query := fmt.Sprintf(`
		WITH %s scored AS %s (
			SELECT s.id, s.normalized_title AS sort_title, s.created_at%s
			FROM songs s
			%s
			WHERE %s
		),
		hits AS (
			SELECT scored.*, count(*) OVER () AS total
			FROM scored
			ORDER BY %s
			LIMIT %s OFFSET %s
		)
		SELECT %s, h.total, %s, %s
		FROM hits h
		JOIN songs s ON s.id = h.id
		ORDER BY %s`,
		cte, materialize, extra, join, where, searchOrderClause(f.Sort, ""),
		a.next(f.Limit), a.next(f.Offset), listingColumns(cards), pageScore,
		excerpt, searchOrderClause(f.Sort, "h."))

	var total int
	songs, err := s.collectSongs(ctx, query, a.values, songPage{cards: cards, size: f.Limit, searchTotal: &total})
	if err == nil && len(songs) == 0 && f.Offset > 0 {
		total, err = s.count(ctx, "count song matches", "WITH "+cte+" hits AS (SELECT 1 FROM songs s WHERE "+where+") SELECT count(*) FROM hits", filterArgs...)
	}
	if err != nil {
		return nil, 0, err
	}
	return songs, total, nil
}

func (s *Store) countSongs(ctx context.Context, where string, values []any) (int, error) {
	return s.count(ctx, "count songs", "SELECT count(*) FROM songs s WHERE "+where, values...)
}

// The zero value reads full summaries for a list of unknown length.
type songPage struct {
	cards       bool
	size        int
	searchTotal *int
}

// collectSongs runs a summary-projection song query and attaches relations.
// Lyrics stay nil (not loaded), not blank.
func (s *Store) collectSongs(ctx context.Context, query string, values []any, page songPage) ([]Song, error) {
	rows, err := s.pool.Query(ctx, query, values...)
	if err != nil {
		return nil, fmt.Errorf("query songs: %w", translateErr(err))
	}
	defer rows.Close()

	// Reuse the scan targets across the page. pgx replaces nullable pointers
	// on every scan, so previously appended songs keep their own values.
	var song Song
	var dest []any
	if page.cards {
		dest = []any{uuidDest(&song.ID), &song.Title, &song.Slug, &song.Language, &song.ReleaseYear}
	} else {
		dest = songSummaryScanDest(&song)
	}
	if page.searchTotal != nil {
		dest = append(dest, page.searchTotal, &song.Score, &song.Snippet)
		if page.cards {
			m := &song.cardMatch
			dest = append(dest, &m.MatchedTitle, &m.MatchedAltTitle, &m.MatchedCredits)
		}
	}
	var songs []Song
	for rows.Next() {
		if err := rows.Scan(dest...); err != nil {
			return nil, fmt.Errorf("scan song: %w", err)
		}
		if songs == nil && page.size > 0 {
			if page.searchTotal != nil {
				page.size = min(page.size, *page.searchTotal)
			}
			songs = make([]Song, 0, page.size)
		}
		songs = append(songs, song)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate songs: %w", err)
	}

	if page.cards {
		return songs, nil
	}
	if err := s.attachRelations(ctx, songs); err != nil {
		return nil, err
	}
	return songs, nil
}

// Mirrored in refresh_songs_denorm (migration 000009).
const recordingOrder = "r.is_first DESC, r.release_year ASC NULLS LAST, r.position ASC, r.id"

const genreRowsSQL = `
		SELECT sg.song_id, g.id, g.name, g.slug
		FROM song_genres sg
		JOIN genres g ON g.id = sg.genre_id
		WHERE sg.song_id = ANY($1)
		ORDER BY g.name`

// attachRelations fills full songs without multiplying rows before LIMIT.
func (s *Store) attachRelations(ctx context.Context, songs []Song) error {
	if len(songs) == 0 {
		return nil
	}

	ids := make([][16]byte, len(songs))
	index := make(map[uuid.UUID]*Song, len(songs))
	for i := range songs {
		ids[i] = songs[i].ID
		index[songs[i].ID] = &songs[i]
	}

	// Fetch all five result sets in a single trip. Resolve performer rows
	// through song IDs so the batch doesn't have to wait for recording IDs.
	batch := &pgx.Batch{}
	batch.Queue(`
		SELECT sc.song_id, sc.person_id, p.slug, p.name, sc.role, sc.position
		FROM song_credits sc
		JOIN people p ON p.id = sc.person_id
		WHERE sc.song_id = ANY($1)
		ORDER BY sc.role, sc.position, p.name`, ids)
	batch.Queue(genreRowsSQL, ids)
	batch.Queue(`
		SELECT r.song_id, r.id, r.label, r.youtube_url, r.youtube_video_id,
		       r.release_year, r.notes, r.is_first, r.position
		FROM recordings r
		WHERE r.song_id = ANY($1)
		ORDER BY `+recordingOrder, ids)
	batch.Queue(`
		SELECT rc.recording_id, rc.person_id, p.slug, p.name, rc.position
		FROM recording_credits rc
		JOIN people p ON p.id = rc.person_id
		WHERE rc.recording_id = ANY(ARRAY(SELECT id FROM recordings WHERE song_id = ANY($1)))
		ORDER BY rc.position, p.name`, ids)
	batch.Queue(`
		SELECT song_id, anon_clicks, user_clicks, list_adds, list_users, score
		FROM song_popularity
		WHERE song_id = ANY($1)`, ids)
	results := s.pool.SendBatch(ctx, batch)
	defer func() { _ = results.Close() }() // Always drain on scan errors. Check Close below on success.
	creditRows, err := results.Query()
	if err != nil {
		return fmt.Errorf("query credits: %w", translateErr(err))
	}

	var songID uuid.UUID
	var c Credit
	_, err = pgx.ForEachRow(creditRows, []any{
		uuidDest(&songID), uuidDest(&c.PersonID), &c.PersonSlug, &c.Name, &c.Role, &c.Position,
	}, func() error {
		if song := index[songID]; song != nil {
			song.Credits = append(song.Credits, c)
		}
		return nil
	})
	if err != nil {
		return fmt.Errorf("iterate credits: %w", err)
	}

	genreRows, err := results.Query()
	if err != nil {
		return fmt.Errorf("query genres: %w", translateErr(err))
	}

	var g Genre
	_, err = pgx.ForEachRow(genreRows, []any{uuidDest(&songID), uuidDest(&g.ID), &g.Name, &g.Slug}, func() error {
		if song := index[songID]; song != nil {
			song.Genres = append(song.Genres, g)
		}
		return nil
	})
	if err != nil {
		return fmt.Errorf("iterate genres: %w", err)
	}

	if err := attachRecordings(results, songs, index); err != nil {
		return err
	}
	if err := attachPopularity(results, index); err != nil {
		return err
	}

	// Normalize nil slices so JSON emits [] rather than null. attachRecordings
	// normalizes its own.
	for i := range songs {
		if songs[i].Credits == nil {
			songs[i].Credits = []Credit{}
		}
		if songs[i].Genres == nil {
			songs[i].Genres = []Genre{}
		}
	}
	return results.Close()
}

// attachRecordings loads each song's recordings and their performers, as two
// queries so a recording is not repeated per performer.
func attachRecordings(
	results pgx.BatchResults, songs []Song,
	index map[uuid.UUID]*Song,
) error {
	// Nil slices become [] for JSON. Deferred to cover both success returns.
	defer func() {
		for i := range songs {
			if songs[i].Recordings == nil {
				songs[i].Recordings = []Recording{}
			}
			for j := range songs[i].Recordings {
				if songs[i].Recordings[j].Performers == nil {
					songs[i].Recordings[j].Performers = []RecordingPerformer{}
				}
			}
		}
	}()

	// This ORDER BY defines "first recording": index 0 is it. `id` breaks the
	// remaining ties. Mirrored in refresh_songs_denorm (migration 000009);
	// TestFirstRecordingRuleHasOneAuthority pins the two together.
	recordingRows, err := results.Query()
	if err != nil {
		return fmt.Errorf("query recordings: %w", translateErr(err))
	}

	var count int
	var songID uuid.UUID
	var r Recording
	_, err = pgx.ForEachRow(recordingRows, []any{
		uuidDest(&songID), uuidDest(&r.ID), &r.Label, &r.YouTubeURL,
		&r.YouTubeVideoID, &r.ReleaseYear, &r.Notes, &r.IsFirst, &r.Position,
	}, func() error {
		if song := index[songID]; song != nil {
			song.Recordings = append(song.Recordings, r)
			count++
		}
		return nil
	})
	if err != nil {
		return fmt.Errorf("iterate recordings: %w", err)
	}

	// Indexed only after every append: pointers taken earlier could point into
	// a reallocated slice, silently losing the performers.
	byRecording := make(map[uuid.UUID]*Recording, count)
	for i := range songs {
		for j := range songs[i].Recordings {
			byRecording[songs[i].Recordings[j].ID] = &songs[i].Recordings[j]
		}
	}

	performerRows, err := results.Query()
	if err != nil {
		return fmt.Errorf("query performers: %w", translateErr(err))
	}

	var recordingID uuid.UUID
	var p RecordingPerformer
	_, err = pgx.ForEachRow(performerRows, []any{
		uuidDest(&recordingID), uuidDest(&p.PersonID), &p.PersonSlug, &p.Name, &p.Position,
	}, func() error {
		if recording := byRecording[recordingID]; recording != nil {
			recording.Performers = append(recording.Performers, p)
		}
		return nil
	})
	if err != nil {
		return fmt.Errorf("iterate performers: %w", err)
	}
	return nil
}

// GetSong loads a single song with its credits, genres and recordings.
func (s *Store) GetSong(ctx context.Context, id uuid.UUID) (*Song, error) {
	return s.getSongWhere(ctx, "s.id = $1", id)
}

// GetSongBySlug is GetSong by the song's address. Separate so the handler
// decides which form a path segment is before asking.
func (s *Store) GetSongBySlug(ctx context.Context, slug string) (*Song, error) {
	return s.getSongWhere(ctx, "s.slug = $1", slug)
}

// SongIDBySlug resolves an address to the song's id only, for callers that do
// not need the row or its relations.
func (s *Store) SongIDBySlug(ctx context.Context, slug string) (uuid.UUID, error) {
	var id uuid.UUID
	err := s.pool.QueryRow(ctx, `SELECT id FROM songs WHERE slug = $1`, slug).Scan(&id)
	if err != nil {
		return uuid.Nil, translateErr(err)
	}
	return id, nil
}

func (s *Store) getSongWhere(ctx context.Context, where string, arg any) (*Song, error) {
	var song Song
	query := "SELECT " + songColumns + " FROM songs s WHERE " + where
	if err := scanSong(s.pool.QueryRow(ctx, query, arg), &song); err != nil {
		return nil, translateErr(err)
	}

	songs := []Song{song}
	if err := s.attachRelations(ctx, songs); err != nil {
		return nil, err
	}
	return &songs[0], nil
}

// actorRef maps a zero actor onto NULL; seeded and imported songs have no
// author.
func actorRef(actor uuid.UUID) *uuid.UUID {
	if actor == uuid.Nil {
		return nil
	}
	return &actor
}

// SongInput is the writable shape of a song. No YouTube link or release year:
// the song's copies are trigger-written and must have no second writer.
type SongInput struct {
	Title      string
	AltTitle   *string
	Lyrics     string
	Language   string
	Notes      *string
	Credits    []Credit
	GenreIDs   []uuid.UUID
	Recordings []RecordingInput
}

// RecordingInput is the writable shape of one recording. Unvalidated: the URL
// and id may disagree (the importer keeps unparseable links); the API layer
// canonicalizes.
type RecordingInput struct {
	Label          *string
	YouTubeURL     *string
	YouTubeVideoID *string
	ReleaseYear    *int
	Notes          *string
	IsFirst        bool
	Position       int
	// Performers can name people inline or by id.
	Performers []RecordingPerformer
}

// SongAddresses walks the same order as sort=oldest without fetching relations.
func (s *Store) SongAddresses(ctx context.Context, limit, offset int) ([]SongAddress, int, error) {
	total, err := s.count(ctx, "count song addresses", "SELECT count(*) FROM songs")
	if err != nil || total == 0 {
		return nil, total, err
	}
	songs, err := queryAll(ctx, s, "song addresses",
		"SELECT slug, updated_at FROM songs ORDER BY created_at, id LIMIT $1 OFFSET $2",
		func(row pgx.Row, a *SongAddress) error { return row.Scan(&a.Slug, &a.UpdatedAt) }, limit, offset)
	return songs, total, err
}

var (
	// ErrSongChanged means another write won after the PATCH snapshot was read.
	ErrSongChanged = errors.New("song has changed")
	// ErrUnknownGenre indicates a stale genre choice in a song form.
	ErrUnknownGenre = errors.New("unknown genre")
)

// CreateSong inserts a song together with its relations, atomically.
func (s *Store) CreateSong(ctx context.Context, in SongInput, actor uuid.UUID) (*Song, error) {
	var id uuid.UUID

	err := s.inTx(ctx, func(tx pgx.Tx) error {
		err := tx.QueryRow(ctx, `
			INSERT INTO songs (title, alt_title, lyrics, language, notes,
			                   created_by, updated_by)
			VALUES ($1, $2, $3, $4, $5, $6, $6)
			RETURNING id`,
			in.Title, in.AltTitle, in.Lyrics, in.Language, in.Notes,
			actorRef(actor)).Scan(&id)
		if err != nil {
			return fmt.Errorf("insert song: %w", translateErr(err))
		}
		return replaceRelations(ctx, tx, id, in, false)
	})
	if err != nil {
		return nil, err
	}
	return s.GetSong(ctx, id)
}

// UpdateSong replaces a song's fields and relations.
func (s *Store) UpdateSong(ctx context.Context, id uuid.UUID, in SongInput, actor uuid.UUID) (*Song, error) {
	return s.updateSong(ctx, id, in, actor, nil)
}

// PatchSong replaces the merged fields and only the supplied relations.
// The version predicate is checked by the UPDATE, including after a lock wait.
func (s *Store) PatchSong(ctx context.Context, id uuid.UUID, in SongInput, actor uuid.UUID, version time.Time) (*Song, error) {
	return s.updateSong(ctx, id, in, actor, &version)
}

func (s *Store) updateSong(ctx context.Context, id uuid.UUID, in SongInput, actor uuid.UUID, version *time.Time) (*Song, error) {
	err := s.inTx(ctx, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `
			UPDATE songs SET title = $2, alt_title = $3, lyrics = $4, language = $5,
			                 notes = $6, updated_by = $7
			WHERE id = $1 AND ($8::timestamptz IS NULL OR updated_at = $8)`,
			id, in.Title, in.AltTitle, in.Lyrics, in.Language, in.Notes, actorRef(actor), version)
		if err != nil {
			return fmt.Errorf("update song: %w", translateErr(err))
		}
		if tag.RowsAffected() == 0 {
			if version != nil {
				return ErrSongChanged
			}
			return ErrNotFound
		}
		return replaceRelations(ctx, tx, id, in, version != nil)
	})
	if err != nil {
		return nil, err
	}
	return s.GetSong(ctx, id)
}

// A nil slice on PATCH leaves that relation alone. An empty slice clears it.
// In particular, preserve recording identities on a title-only PATCH.
func replaceRelations(ctx context.Context, tx pgx.Tx, songID uuid.UUID, in SongInput, partial bool) error {
	people, err := inlinePeople(ctx, tx, in)
	if err != nil {
		return err
	}
	if !partial || in.Credits != nil {
		if err := replaceCredits(ctx, tx, songID, in.Credits, people); err != nil {
			return err
		}
	}
	if !partial || in.GenreIDs != nil {
		if err := replaceGenres(ctx, tx, songID, in.GenreIDs); err != nil {
			return err
		}
	}
	if !partial || in.Recordings != nil {
		return replaceRecordings(ctx, tx, songID, in.Recordings, people)
	}
	return nil
}

func replaceCredits(ctx context.Context, tx pgx.Tx, songID uuid.UUID, credits []Credit, people map[string]uuid.UUID) error {
	if _, err := tx.Exec(ctx, `DELETE FROM song_credits WHERE song_id = $1`, songID); err != nil {
		return fmt.Errorf("clear credits: %w", translateErr(err))
	}
	for _, c := range credits {
		if c.PersonID == uuid.Nil {
			c.PersonID = people[c.Name]
		}
		_, err := tx.Exec(ctx, `
			INSERT INTO song_credits (song_id, person_id, role, position)
			VALUES ($1, $2, $3, $4)
			ON CONFLICT (song_id, person_id, role) DO UPDATE SET position = EXCLUDED.position`,
			songID, c.PersonID, c.Role, c.Position)
		if err != nil {
			return fmt.Errorf("insert credit: %w", translateErr(err))
		}
	}

	return nil
}

func replaceGenres(ctx context.Context, tx pgx.Tx, songID uuid.UUID, ids []uuid.UUID) error {
	if _, err := tx.Exec(ctx, `DELETE FROM song_genres WHERE song_id = $1`, songID); err != nil {
		return fmt.Errorf("clear genres: %w", translateErr(err))
	}
	for _, gid := range ids {
		_, err := tx.Exec(ctx, `
			INSERT INTO song_genres (song_id, genre_id) VALUES ($1, $2)
			ON CONFLICT DO NOTHING`, songID, gid)
		if err != nil {
			if isPGCode(err, pgForeignKeyViolation) {
				return ErrUnknownGenre
			}
			return fmt.Errorf("insert genre: %w", translateErr(err))
		}
	}

	return nil
}

func replaceRecordings(ctx context.Context, tx pgx.Tx, songID uuid.UUID, recordings []RecordingInput, people map[string]uuid.UUID) error {
	// The performers cascade from the recordings, so one delete covers both.
	if _, err := tx.Exec(ctx, `DELETE FROM recordings WHERE song_id = $1`, songID); err != nil {
		return fmt.Errorf("clear recordings: %w", translateErr(err))
	}
	for _, r := range recordings {
		var recordingID uuid.UUID
		err := tx.QueryRow(ctx, `
			INSERT INTO recordings (song_id, label, youtube_url, youtube_video_id,
			                        release_year, notes, is_first, position)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
			RETURNING id`,
			songID, r.Label, r.YouTubeURL, r.YouTubeVideoID, r.ReleaseYear,
			r.Notes, r.IsFirst, r.Position).Scan(&recordingID)
		if err != nil {
			// A second is_first is a unique violation (conflict); the API refuses
			// it first, this is the backstop.
			return fmt.Errorf("insert recording: %w", translateErr(err))
		}
		for _, p := range r.Performers {
			if p.PersonID == uuid.Nil {
				p.PersonID = people[p.Name]
			}
			// ON CONFLICT: a payload may name the same person twice.
			_, err := tx.Exec(ctx, `
				INSERT INTO recording_credits (recording_id, person_id, position)
				VALUES ($1, $2, $3)
				ON CONFLICT (recording_id, person_id) DO UPDATE SET position = EXCLUDED.position`,
				recordingID, p.PersonID, p.Position)
			if err != nil {
				return fmt.Errorf("insert performer: %w", translateErr(err))
			}
		}
	}
	return nil
}

// DeleteSong removes a song. Credits, genre links, and list entries cascade.
func (s *Store) DeleteSong(ctx context.Context, id uuid.UUID) error {
	return s.execExpectingRow(ctx, "delete song", `DELETE FROM songs WHERE id = $1`, id)
}

// ReleaseYearCount groups songs by their primary recording, just as the year filters do.
type ReleaseYearCount struct {
	Year      int `json:"year"`
	SongCount int `json:"song_count"`
}

// ReleaseYears returns populated release years in chronological order.
func (s *Store) ReleaseYears(ctx context.Context) ([]ReleaseYearCount, error) {
	return queryAll(ctx, s, "release years", `
 SELECT release_year, count(*) FROM songs
 WHERE release_year IS NOT NULL GROUP BY release_year ORDER BY release_year`,
		func(row pgx.Row, result *ReleaseYearCount) error {
			return row.Scan(&result.Year, &result.SongCount)
		})
}

// SongAddressBatch walks the primary key for the sitemap. Read one extra
// row to detect the last batch without counting the catalog on every page.
func (s *Store) SongAddressBatch(ctx context.Context, after *uuid.UUID, limit int) ([]SongAddress, string, error) {
	query := "SELECT id, slug, updated_at FROM songs"
	args := []any{limit + 1}
	if after != nil {
		query += " WHERE id > $2"
		args = append(args, *after)
	}
	var last uuid.UUID
	var count int
	rows, err := queryAll(ctx, s, "song address batch", query+" ORDER BY id LIMIT $1",
		func(row pgx.Row, a *SongAddress) error {
			var id uuid.UUID
			if err := row.Scan(&id, &a.Slug, &a.UpdatedAt); err != nil {
				return err
			}
			count++
			if count == limit {
				last = id
			}
			return nil
		}, args...)
	if err != nil {
		return nil, "", err
	}
	if len(rows) > limit {
		return rows[:limit], last.String(), nil
	}
	if rows == nil {
		rows = []SongAddress{}
	}
	return rows, "", nil
}
