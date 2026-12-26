package api

import (
	"cmp"
	"context"
	"errors"
	"log/slog"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"

	"github.com/christos/lyrics/backend/internal/auth"
	"github.com/christos/lyrics/backend/internal/httpx"
	"github.com/christos/lyrics/backend/internal/store"
)

// creditRequest identifies a credited person either by ID or by a name, which
// creates the person inline.
type creditRequest struct {
	PersonID *uuid.UUID `json:"person_id"`
	Name     string     `json:"name"`
	Role     string     `json:"role"`
	Position int        `json:"position"`
}

// recordingPerformerRequest names a performer the same two ways a credit names
// a person: by id, or by a name for one to be created.
type recordingPerformerRequest struct {
	PersonID *uuid.UUID `json:"person_id"`
	Name     string     `json:"name"`
	Position int        `json:"position"`
}

// recordingRequest is one recording as written. No video id: it is derived from
// the URL, so a caller cannot state a link and an id that disagree.
type recordingRequest struct {
	Label       *string                     `json:"label"`
	YouTubeURL  *string                     `json:"youtube_url"`
	ReleaseYear *int                        `json:"release_year"`
	Notes       *string                     `json:"notes"`
	IsFirst     bool                        `json:"is_first"`
	Position    int                         `json:"position"`
	Performers  []recordingPerformerRequest `json:"performers"`
}

// songRequest is the full write shape. The song's youtube_* and release_year
// are trigger-written copies and must never appear here.
type songRequest struct {
	Title      string             `json:"title"`
	AltTitle   *string            `json:"alt_title"`
	Lyrics     string             `json:"lyrics"`
	Language   string             `json:"language"`
	Notes      *string            `json:"notes"`
	Credits    []creditRequest    `json:"credits"`
	GenreIDs   []uuid.UUID        `json:"genre_ids"`
	Recordings []recordingRequest `json:"recordings"`
}

// songPatchRequest is the PATCH shape for a song: every field is optional, and
// an absent one means "leave it alone". Decoding songRequest instead would
// silently blank every omitted field.
type songPatchRequest struct {
	ExpectedUpdatedAt *time.Time       `json:"expected_updated_at"`
	Title             *string          `json:"title"`
	AltTitle          optionalString   `json:"alt_title"`
	Lyrics            *string          `json:"lyrics"`
	Language          *string          `json:"language"`
	Notes             optionalString   `json:"notes"`
	Credits           *[]creditRequest `json:"credits"`
	GenreIDs          *[]uuid.UUID     `json:"genre_ids"`
	// nil is an absent key; an explicit `[]` removes them all.
	Recordings *[]recordingRequest `json:"recordings"`
}

// merge overlays the patch onto the stored song, so create and update share
// toInput's validation.
//
// `existing` must come from a single-song read (listings omit lyrics). The
// Lyrics deref is unguarded on purpose: nil is a wiring bug, better a panic
// than a song emptied of its lyrics.
func (p songPatchRequest) merge(existing *store.Song) songRequest {
	req := songRequest{
		Title:    existing.Title,
		AltTitle: existing.AltTitle,
		Lyrics:   *existing.Lyrics,
		Language: existing.Language,
		Notes:    existing.Notes,
	}

	if p.Title != nil {
		req.Title = *p.Title
	}
	if p.Lyrics != nil {
		req.Lyrics = *p.Lyrics
	}
	if p.Language != nil {
		req.Language = *p.Language
	}
	if p.AltTitle.Set {
		req.AltTitle = p.AltTitle.Value
	}
	if p.Notes.Set {
		req.Notes = p.Notes.Value
	}
	// A nil slice pointer is an absent key; an explicit `[]` removes them all.
	if p.Credits != nil {
		req.Credits = *p.Credits
	}
	if p.GenreIDs != nil {
		req.GenreIDs = *p.GenreIDs
	}
	if p.Recordings != nil {
		req.Recordings = *p.Recordings
	}
	return req
}

// storedRecordingLinks indexes the song's recordings by their stored YouTube
// link, trimmed; a create gets an empty map and so never exempts anything.
// Keyed on the URL because recording ids do not survive replacement.
func storedRecordingLinks(existing *store.Song) map[string]recordingLink {
	stored := map[string]recordingLink{}
	if existing == nil {
		return stored
	}
	for _, r := range existing.Recordings {
		if r.YouTubeURL == nil {
			continue
		}
		if u := strings.TrimSpace(*r.YouTubeURL); u != "" {
			if _, seen := stored[u]; !seen {
				stored[u] = recordingLink{url: r.YouTubeURL, videoID: r.YouTubeVideoID}
			}
		}
	}
	return stored
}

// toInput validates the whole payload before the store resolves inline names.
// existing is only consulted for the stored-link exemption.
func toInput(req songRequest, existing *store.Song) (store.SongInput, error) {
	problems := validationErrors{}

	title := strings.TrimSpace(req.Title)
	switch {
	case title == "":
		problems.add("title", "Title is required.")
	case utf8.RuneCountInString(title) > maxTitleLen:
		problems.add("title", "Title is too long.")
	}

	if utf8.RuneCountInString(req.Lyrics) > maxLyricsLen {
		problems.add("lyrics", "Lyrics are too long.")
	}

	language := strings.ToLower(strings.TrimSpace(req.Language))
	if language == "" {
		language = "el"
	}
	if !languagePattern.MatchString(language) {
		problems.add("language", "Language must be a two-letter code such as \"el\" or \"en\".")
	}

	notes := trimmedPtr(req.Notes)
	if notes != nil && utf8.RuneCountInString(*notes) > maxNotesLen {
		problems.add("notes", "Notes are too long.")
	}

	if len(req.GenreIDs) > maxGenreRefs {
		problems.add("genre_ids", "Too many genres.")
	}
	checkCredits(req.Credits, problems)
	checkRecordings(req.Recordings, problems)

	// Before the early return, so a bad link is reported with the rest.
	stored := storedRecordingLinks(existing)
	links := make([]recordingLink, len(req.Recordings))
	for i, rec := range req.Recordings {
		trimmed := trimmedPtr(rec.YouTubeURL)
		if trimmed == nil {
			continue
		}
		id, ok := parseYouTubeURL(*trimmed)
		match, exempt := stored[*trimmed]
		switch {
		case ok:
			// Canonical URL, so tracking parameters do not accumulate.
			canonical := "https://www.youtube.com/watch?v=" + id
			links[i] = recordingLink{url: &canonical, videoID: &id}

		case exempt:
			// An unparseable link the importer stored, sent back unchanged: carry
			// it through as is rather than refuse a field the caller never edited.
			links[i] = match

		default:
			problems.add(recordingField(i)+".youtube_url", "Not a recognizable YouTube link.")
		}
	}

	if !problems.empty() {
		return store.SongInput{}, httpx.Validation("The song could not be saved.").WithDetails(problems)
	}

	return store.SongInput{
		Title:      title,
		AltTitle:   trimmedPtr(req.AltTitle),
		Lyrics:     req.Lyrics,
		Language:   language,
		Notes:      notes,
		Credits:    creditInputs(req.Credits),
		GenreIDs:   req.GenreIDs,
		Recordings: recordingInputs(req.Recordings, links),
	}, nil
}

// creditField names a credit by its index for the field-level error map.
func creditField(i int) string { return "credits[" + strconv.Itoa(i) + "]" }

// recordingField names a recording by its index, and performerField one of its
// performers, for the field-level error map. The editor looks messages up by
// exactly these keys.
func recordingField(i int) string { return "recordings[" + strconv.Itoa(i) + "]" }

func performerField(i, j int) string {
	return recordingField(i) + ".performers[" + strconv.Itoa(j) + "]"
}

// recordingLink is a recording's link as it will be stored: the canonical URL
// and the id parsed out of it, or a stored pair carried through unchanged.
type recordingLink struct {
	url     *string
	videoID *string
}

// creditRole normalizes the requested role. The second result reports whether
// it is one the schema accepts.
func (c creditRequest) creditRole() (store.CreditRole, bool) {
	role := store.CreditRole(strings.ToLower(strings.TrimSpace(c.Role)))
	return role, role.Valid()
}

// checkCredits validates the shape of the credit list without touching the
// database, so a payload that will be rejected never reaches the person upsert.
func checkCredits(requested []creditRequest, problems validationErrors) {
	if len(requested) > maxCredits {
		problems.add("credits", "Too many credits.")
		return
	}

	for i, c := range requested {
		field := creditField(i)

		if _, ok := c.creditRole(); !ok {
			problems.add(field+".role", "Role must be composer or lyricist.")
			continue
		}
		checkPersonRef(field, c.PersonID, c.Name, problems)
	}
}

// checkPersonRef validates the two ways a payload can name a person: an id, or
// a name to create one from. Shared by credits and performers.
func checkPersonRef(field string, personID *uuid.UUID, name string, problems validationErrors) {
	if personID != nil {
		return
	}
	trimmed := strings.TrimSpace(name)
	switch {
	case trimmed == "":
		problems.add(field, "Either person_id or name is required.")
	case utf8.RuneCountInString(trimmed) > maxNameLen:
		problems.add(field+".name", "Name is too long.")
	}
}

// checkRecordings validates the shape of the recording list without touching
// the database, like checkCredits.
func checkRecordings(requested []recordingRequest, problems validationErrors) {
	if len(requested) > maxRecordings {
		problems.add("recordings", "Too many recordings.")
		return
	}

	performers := 0
	firsts := 0
	for _, rec := range requested {
		performers += len(rec.Performers)
		if rec.IsFirst {
			firsts++
		}
	}
	if performers > maxPerformers {
		problems.add("recordings", "Too many performers.")
		return
	}
	// The unique index is the backstop; this gives the form a 422 instead.
	if firsts > 1 {
		problems.add("recordings", "At most one recording can be marked as the first.")
	}

	for i, rec := range requested {
		field := recordingField(i)

		if label := trimmedPtr(rec.Label); label != nil && utf8.RuneCountInString(*label) > maxLabelLen {
			problems.add(field+".label", "Label is too long.")
		}
		if notes := trimmedPtr(rec.Notes); notes != nil && utf8.RuneCountInString(*notes) > maxNotesLen {
			problems.add(field+".notes", "Notes are too long.")
		}
		if rec.ReleaseYear != nil && (*rec.ReleaseYear < 1000 || *rec.ReleaseYear > 2200) {
			problems.add(field+".release_year", "Release year must be between 1000 and 2200.")
		}

		for j, p := range rec.Performers {
			checkPersonRef(performerField(i, j), p.PersonID, p.Name, problems)
		}
	}
}

// personRef preserves an id in preference to any accompanying display name.
func personRef(id *uuid.UUID, name string) (uuid.UUID, string) {
	if id != nil {
		return *id, ""
	}
	return uuid.Nil, strings.TrimSpace(name)
}

// Preserve nil (omitted) versus [] (clear) on both collections.
func creditInputs(requested []creditRequest) []store.Credit {
	if requested == nil {
		return nil
	}
	credits := make([]store.Credit, len(requested))
	for i, c := range requested {
		id, name := personRef(c.PersonID, c.Name)
		role, _ := c.creditRole()
		credits[i] = store.Credit{PersonID: id, Name: name, Role: role, Position: c.Position}
	}
	return credits
}

func recordingInputs(requested []recordingRequest, links []recordingLink) []store.RecordingInput {
	if requested == nil {
		return nil
	}
	recordings := make([]store.RecordingInput, 0, len(requested))
	for i, rec := range requested {
		performers := make([]store.RecordingPerformer, len(rec.Performers))
		for j, p := range rec.Performers {
			id, name := personRef(p.PersonID, p.Name)
			performers[j] = store.RecordingPerformer{PersonID: id, Name: name, Position: p.Position}
		}
		recordings = append(recordings, store.RecordingInput{
			Label:          trimmedPtr(rec.Label),
			YouTubeURL:     links[i].url,
			YouTubeVideoID: links[i].videoID,
			ReleaseYear:    rec.ReleaseYear,
			Notes:          trimmedPtr(rec.Notes),
			IsFirst:        rec.IsFirst,
			Position:       rec.Position,
			Performers:     performers,
		})
	}
	// Tied positions (including omitted positions) would otherwise leave
	// the first video to a freshly generated UUID. Resolve ties in input order.
	slices.SortStableFunc(recordings, func(a, b store.RecordingInput) int { return cmp.Compare(a.Position, b.Position) })
	for i := 1; i < len(recordings); i++ {
		if recordings[i].Position == recordings[i-1].Position {
			for j := range recordings {
				recordings[j].Position = j
			}
			break
		}
	}
	return recordings
}

func (s *Server) handleSongAddresses(w http.ResponseWriter, r *http.Request) error {
	if cursor := r.URL.Query().Get("cursor"); cursor != "" {
		var after *uuid.UUID
		if cursor != "start" {
			id, err := uuid.Parse(cursor)
			if err != nil {
				return httpx.BadRequest("Invalid song cursor.")
			}
			after = &id
		}
		songs, next, err := s.store.SongAddressBatch(r.Context(), after, 1000)
		if err != nil {
			return storeError(err, "Songs")
		}
		httpx.JSON(w, http.StatusOK, map[string]any{"data": songs, "next": next})
		return nil
	}
	limit, offset := httpx.Pagination(r.URL.Query())
	songs, total, err := s.store.SongAddresses(r.Context(), limit, offset)
	if err != nil {
		return storeError(err, "Songs")
	}
	httpx.JSON(w, http.StatusOK, httpx.NewListResponse(songs, total, limit, offset))
	return nil
}

func (s *Server) handleListSongs(w http.ResponseWriter, r *http.Request) error {
	// Parsed once: Query() re-parses on every call.
	q := r.URL.Query()
	limit, offset := httpx.Pagination(q)

	// Rejected rather than ignored: an unknown sort would otherwise list as newest.
	sort := store.SongSort(strings.ToLower(strings.TrimSpace(q.Get("sort"))))
	if !sort.Valid() {
		return httpx.BadRequest("Sort must be relevance, title, newest, oldest, or popularity.")
	}

	filter := store.SongFilter{
		Query:     strings.TrimSpace(q.Get("q")),
		GenreSlug: strings.TrimSpace(q.Get("genre_slug")),
		Language:  strings.ToLower(strings.TrimSpace(q.Get("language"))),
		Sort:      sort,
		Limit:     limit,
		Offset:    offset,
	}

	var err error
	if filter.PersonID, err = queryUUID(q, "person"); err != nil {
		return err
	}
	// `artist` is a kept alias of `performer` for shared links; both at once is
	// a 400 rather than an unstated precedence.
	performer, err := queryUUID(q, "performer")
	if err != nil {
		return err
	}
	artist, err := queryUUID(q, "artist")
	if err != nil {
		return err
	}
	if performer != nil && artist != nil {
		return httpx.BadRequest("Use either performer or artist, not both.")
	}
	if performer != nil {
		filter.PerformerID = performer
	} else {
		filter.PerformerID = artist
	}
	if filter.ComposerID, err = queryUUID(q, "composer"); err != nil {
		return err
	}
	if filter.LyricistID, err = queryUUID(q, "lyricist"); err != nil {
		return err
	}
	if filter.GenreID, err = queryUUID(q, "genre"); err != nil {
		return err
	}
	if filter.CreatedBy, err = queryUUID(q, "created_by"); err != nil {
		return err
	}
	if filter.YearFrom, err = queryInt(q, "year_from"); err != nil {
		return err
	}
	if filter.YearTo, err = queryInt(q, "year_to"); err != nil {
		return err
	}

	if q.Get("view") == "card" {
		ctx := r.Context()
		key := ""
		if filter == (store.SongFilter{Sort: store.SortNewest, Limit: 20}) {
			key = "home"
		}
		return s.catalog.serve(w, key, func() (any, error) {
			cards, total, err := s.store.ListSongCards(ctx, filter)
			if err != nil {
				return nil, storeError(err, "Songs")
			}
			result := struct {
				httpx.ListResponse[store.SongCard]
				Artist *store.ArtistMatch `json:"artist,omitempty"`
			}{ListResponse: httpx.NewListResponse(cards, total, limit, offset)}
			// A full-catalog credit count would be misleading inside a filter.
			if filter.Query != "" && offset == 0 && filter == (store.SongFilter{Query: filter.Query, Sort: sort, Limit: limit}) {
				lookup, cancel := context.WithTimeout(ctx, 100*time.Millisecond)
				defer cancel()
				result.Artist, err = s.store.MatchingArtist(lookup, filter.Query)
				if err != nil && ctx.Err() == nil {
					slog.Warn("artist match unavailable", "error", err)
				}
			}
			return result, nil
		})
	}
	songs, total, err := s.store.ListSongs(r.Context(), filter)
	if err != nil {
		return storeError(err, "Songs")
	}

	httpx.JSON(w, http.StatusOK, httpx.NewListResponse(songs, total, limit, offset))
	return nil
}

func queryInt(q url.Values, name string) (*int, error) {
	raw := strings.TrimSpace(q.Get(name))
	if raw == "" {
		return nil, nil
	}
	v, err := strconv.Atoi(raw)
	if err != nil {
		return nil, httpx.BadRequest("Query parameter %q must be a number.", name)
	}
	return &v, nil
}

func (s *Server) handleGetSong(w http.ResponseWriter, r *http.Request) error {
	song, err := s.songRef(r, "id")
	if err != nil {
		return err
	}
	// Keep recommendations optional and off listing, write and preflight reads.
	ctx, cancel := context.WithTimeout(r.Context(), 250*time.Millisecond)
	defer cancel()
	related, err := s.store.RelatedSongs(ctx, song.ID)
	if err != nil && r.Context().Err() == nil {
		slog.Warn("related songs unavailable", "song", song.ID, "error", err)
	}
	httpx.JSON(w, http.StatusOK, struct {
		*store.Song
		Related []store.RelatedSong `json:"related,omitempty"`
	}{song, related})
	return nil
}

func (s *Server) handleCreateSong(w http.ResponseWriter, r *http.Request) error {
	var req songRequest
	if err := httpx.DecodeJSON(w, r, &req); err != nil {
		return err
	}

	input, err := toInput(req, nil)
	if err != nil {
		return err
	}

	user := auth.MustFromContext(r.Context())
	song, err := s.store.CreateSong(r.Context(), input, user.ID)
	if err != nil {
		return songWriteError(err)
	}

	s.catalog.invalidate()
	httpx.JSON(w, http.StatusCreated, song)
	return nil
}

func songWriteError(err error) error {
	if errors.Is(err, store.ErrUnknownGenre) {
		return httpx.Validation("The song could not be saved.").WithDetails(validationErrors{
			"genre_ids": "A selected genre no longer exists. Refresh the genre choices and try again.",
		})
	}
	return storeError(err, "Song")
}

func (s *Server) handleUpdateSong(w http.ResponseWriter, r *http.Request) error {
	user := auth.MustFromContext(r.Context())
	// Resolve the original song only once. If a deletion frees its slug, no
	// retry should update a new song that has since claimed the address.
	id, err := s.songID(r, "id")
	if err != nil {
		return err
	}
	var patch songPatchRequest
	// A legacy client can omit the version. If a concurrent update wins,
	// reapply only the submitted fields to its result, with a bounded retry.
	// Editor snapshots are never silently rebased.
	const attempts = 3
	for attempt := range attempts {
		existing, err := s.store.GetSong(r.Context(), id)
		if err != nil {
			return storeError(err, "Song")
		}
		if !auth.CanEditSong(user, existing.CreatedBy) {
			return httpx.Forbidden("You can only edit songs you added.")
		}
		if attempt == 0 {
			if err := httpx.DecodeJSON(w, r, &patch); err != nil {
				return err
			}
		}
		if patch.ExpectedUpdatedAt != nil && !patch.ExpectedUpdatedAt.Equal(existing.UpdatedAt) {
			break
		}
		input, err := toInput(patch.merge(existing), existing)
		if err != nil {
			return err
		}
		song, err := s.store.PatchSong(r.Context(), existing.ID, input, user.ID, existing.UpdatedAt)
		if errors.Is(err, store.ErrSongChanged) {
			if patch.ExpectedUpdatedAt != nil {
				break
			}
			continue
		}
		if err != nil {
			return songWriteError(err)
		}
		s.catalog.invalidate()
		httpx.JSON(w, http.StatusOK, song)
		return nil
	}
	return httpx.Conflict("This song changed while you were editing. Keep your draft and compare it with the latest version before saving.")
}

func (s *Server) handleDeleteSong(w http.ResponseWriter, r *http.Request) error {
	id, err := s.songID(r, "id")
	if err != nil {
		return err
	}
	if err := s.store.DeleteSong(r.Context(), id); err != nil {
		return storeError(err, "Song")
	}
	s.catalog.invalidate()
	httpx.NoContent(w)
	return nil
}

func (s *Server) handleReleaseYears(w http.ResponseWriter, r *http.Request) error {
	years, err := s.store.ReleaseYears(r.Context())
	if err != nil {
		return storeError(err, "Release years")
	}
	httpx.JSON(w, http.StatusOK, httpx.NewListResponse(years, len(years), len(years), 0))
	return nil
}
