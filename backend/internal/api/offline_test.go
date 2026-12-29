package api_test

import (
	"net/http"
	"testing"

	"github.com/google/uuid"

	"github.com/christos/lyrics/backend/internal/store"
)

func TestOfflineLists(t *testing.T) {
	h := newHarness(t)
	user, token := h.userAndToken("reader@example.com", store.RoleUser)
	other := h.tokenFor("other@example.com", store.RoleUser)
	const path = "/api/v1/offline-lists"
	if res := h.do("GET", path, "", nil); res.StatusCode != http.StatusUnauthorized {
		t.Fatal(res.StatusCode)
	}
	h.seedList(other, map[string]any{"name": "Someone else", "is_public": true})
	list := h.seedList(token, map[string]any{"name": "Personal"})
	first, second := h.seedSong(nil, "First"), h.seedSong(nil, "Second")
	for _, id := range []string{first, second} {
		if res := h.do("PUT", "/api/v1/lists/"+list.ID.String()+"/songs/"+id, token, nil); res.StatusCode != http.StatusNoContent {
			t.Fatal(res.StatusCode)
		}
	}
	read := func() []store.OfflineVersion {
		t.Helper()
		type manifest struct {
			Owner uuid.UUID           `json:"owner_id"`
			Lists []store.OfflineList `json:"lists"`
		}
		got := decode[manifest](t, h.do("GET", path, token, nil))
		if got.Owner != user.ID {
			t.Fatal(got)
		}
		var found []store.OfflineVersion
		for _, l := range got.Lists {
			if l.Name == "Someone else" || l.Songs == nil {
				t.Fatal(l)
			}
			if l.ID == list.ID {
				found = l.Songs
			}
		}
		return found
	}
	if rows := read(); len(rows) != 2 || rows[0].ID.String() != first || rows[1].ID.String() != second || rows[0].UpdatedAt.IsZero() {
		t.Fatal(rows)
	}
	if err := h.store.DeleteSong(t.Context(), uuid.MustParse(first)); err != nil {
		t.Fatal(err)
	}
	if rows := read(); len(rows) != 1 || rows[0].ID.String() != second {
		t.Fatal(rows)
	}
}

func TestOfflineSongs(t *testing.T) {
	h := newHarness(t)
	user, token := h.userAndToken("reader@example.com", store.RoleUser)
	other := h.tokenFor("other@example.com", store.RoleUser)
	list := h.seedList(token, map[string]any{"name": "Private"})
	id := h.seedSong(nil, "First")
	if res := h.do("PUT", "/api/v1/lists/"+list.ID.String()+"/songs/"+id, token, nil); res.StatusCode != http.StatusNoContent {
		t.Fatal(res.StatusCode)
	}
	read := func(tok string, ids ...string) *http.Response {
		return h.do("POST", "/api/v1/offline-songs", tok, map[string]any{"song_ids": ids})
	}
	type batch struct {
		Owner uuid.UUID           `json:"owner_id"`
		Songs []store.OfflineSong `json:"songs"`
	}
	got := decode[batch](t, read(token, id))
	if got.Owner != user.ID || len(got.Songs) != 1 || got.Songs[0].ID.String() != id || got.Songs[0].Lyrics != "some lyrics" {
		t.Fatal(got)
	}
	if read("", id).StatusCode != http.StatusUnauthorized || read(other, id).StatusCode != http.StatusNotFound || read(token, id, uuid.NewString()).StatusCode != http.StatusNotFound {
		t.Fatal("unexpected access to missing songs")
	}
	many := make([]string, 51)
	for i := range many {
		many[i] = uuid.NewString()
	}
	if read(token, many...).StatusCode != http.StatusBadRequest || read(token).StatusCode != http.StatusBadRequest {
		t.Fatal("accepted invalid batch size")
	}
}
