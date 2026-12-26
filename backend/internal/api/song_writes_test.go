package api_test

import (
	"errors"
	"net/http"
	"slices"
	"testing"

	"github.com/google/uuid"

	"github.com/christos/lyrics/backend/internal/httpx"
	"github.com/christos/lyrics/backend/internal/store"
)

func TestSongPatchRejectsAStaleEditor(t *testing.T) {
	h := newHarness(t)
	user, token := h.userAndToken("editor@example.com", store.RoleContributor)
	path := "/api/v1/songs/" + h.seedSong(user, "First")
	original := decode[store.Song](t, h.do("GET", path, token, nil))
	body := map[string]any{"expected_updated_at": original.UpdatedAt, "title": "Updated"}
	if res := h.do("PATCH", path, token, body); res.StatusCode != http.StatusOK {
		t.Fatalf("current version: %d", res.StatusCode)
	}
	body["title"] = "Stale"
	if res := h.do("PATCH", "/api/v1/songs/"+original.Slug, token, body); res.StatusCode != http.StatusConflict {
		t.Fatalf("stale edit: %d", res.StatusCode)
	}
	saved := decode[store.Song](t, h.do("GET", path, token, nil))
	if saved.Title != "Updated" {
		t.Fatal("stale edit overwrote the new title")
	}
	// Exercise the database predicate separately: both API requests could
	// have seen the same version before reaching the UPDATE.
	_, err := h.store.PatchSong(t.Context(), original.ID, store.SongInput{Title: "Stale", Language: "el"}, user.ID, original.UpdatedAt)
	if !errors.Is(err, store.ErrSongChanged) {
		t.Fatalf("stale store write: %v", err)
	}
}

func TestSongWriteCommitsInlinePeopleOnlyOnSuccess(t *testing.T) {
	h := newHarness(t)
	token := h.tokenFor("editor@example.com", store.RoleContributor)
	body := map[string]any{
		"title": "One", "genre_ids": []uuid.UUID{uuid.New()},
		"credits":    []map[string]string{{"name": "Maya", "role": "composer"}},
		"recordings": []map[string]any{{"performers": []map[string]any{{"name": "MAYA"}, {"name": "Andy", "position": 1}}}},
	}
	rejected := h.do("POST", "/api/v1/songs", token, body)
	if rejected.StatusCode != http.StatusUnprocessableEntity {
		t.Fatalf("missing genre: %d", rejected.StatusCode)
	}
	people, total, err := h.store.ListPeople(t.Context(), store.PersonFilter{})
	if err != nil || total != 0 {
		t.Fatalf("orphan people %v after failed save: %v", people, err)
	}
	delete(body, "genre_ids")
	saved := decode[store.Song](t, h.do("POST", "/api/v1/songs", token, body))
	if len(saved.Credits) != 1 || len(saved.Recordings) != 1 || len(saved.Recordings[0].Performers) != 2 {
		t.Fatalf("missing people: %+v", saved)
	}
	first := saved.Recordings[0].Performers
	if first[0].PersonID != saved.Credits[0].PersonID || first[0].Name != "Maya" {
		t.Fatalf("unified name: %v", first)
	}
}

func TestSongPatchPreservesTiedRecordings(t *testing.T) {
	h := newHarness(t)
	token := h.tokenFor("editor@example.com", store.RoleContributor)
	created := decode[store.Song](t, h.do("POST", "/api/v1/songs", token, map[string]any{
		"title": "Tied",
		"recordings": []map[string]any{
			{"label": "A", "youtube_url": "https://youtu.be/aaaaaaaaaaa", "release_year": 1972},
			{"label": "B", "youtube_url": "https://youtu.be/bbbbbbbbbbb", "release_year": 1972},
		},
	}))
	if len(created.Recordings) != 2 || created.Recordings[0].Position >= created.Recordings[1].Position || created.YouTubeVideoID == nil || *created.YouTubeVideoID != "aaaaaaaaaaa" {
		t.Fatalf("tied recordings: %+v", created.Recordings)
	}
	updated := decode[store.Song](t, h.do("PATCH", "/api/v1/songs/"+created.Slug, token, map[string]string{"title": "Another title"}))
	if !slices.EqualFunc(created.Recordings, updated.Recordings, func(a, b store.Recording) bool { return a.ID == b.ID }) {
		t.Fatal("title edit replaced or reordered recordings")
	}
}

func TestSongAddresses(t *testing.T) {
	h := newHarness(t)
	for _, title := range []string{"First", "Second", "Third"} {
		h.seedSong(nil, title)
	}
	page := decode[httpx.ListResponse[map[string]string]](t, h.do("GET", "/api/v1/song-addresses?limit=1&offset=1", "", nil))
	if page.Meta.Total != 3 || page.Meta.Offset != 1 || page.Meta.Limit != 1 || len(page.Data) != 1 {
		t.Fatalf("page: %+v", page)
	}
	if row := page.Data[0]; len(row) != 2 || row["slug"] != "second" || row["updated_at"] == "" {
		t.Fatalf("unexpected projection %v", row)
	}
}

func TestSongAddressCursor(t *testing.T) {
	h := newHarness(t)
	for _, title := range []string{"One", "Two", "Three"} {
		h.seedSong(nil, title)
	}
	first, next, err := h.store.SongAddressBatch(t.Context(), nil, 2)
	if err != nil || len(first) != 2 || next == "" {
		t.Fatalf("first batch: %v %q %v", first, next, err)
	}
	const path = "/api/v1/song-addresses?cursor="
	type batch struct {
		Data []store.SongAddress
		Next string
	}
	all := decode[batch](t, h.do("GET", path+"start", "", nil))
	last := decode[batch](t, h.do("GET", path+next, "", nil))
	sameAddress := func(a, b store.SongAddress) bool {
		return a.Slug == b.Slug && a.UpdatedAt.Equal(b.UpdatedAt)
	}
	if len(all.Data) != 3 || all.Next != "" || len(last.Data) != 1 || last.Next != "" ||
		!slices.EqualFunc(all.Data, append(first, last.Data...), sameAddress) {
		t.Fatalf("all=%v, last=%v", all, last)
	}
	if res := h.do("GET", path+"invalid", "", nil); res.StatusCode != http.StatusBadRequest {
		t.Fatalf("invalid cursor: %d", res.StatusCode)
	}
}
