package api_test

import (
	"net/http"
	"testing"

	"github.com/christos/lyrics/backend/internal/store"
	"github.com/christos/lyrics/backend/internal/testutil"
)

func TestCatalogProfiles(t *testing.T) {
	h := newHarness(t)
	_, admin := h.userAndToken("admin@example.org", store.RoleAdmin)
	_, contributor := h.userAndToken("editor@example.org", store.RoleContributor)
	artist := decode[store.Person](t, h.do("POST", "/api/v1/people", contributor, map[string]string{"name": "Artist"}))
	genre := decode[store.Genre](t, h.do("POST", "/api/v1/genres", contributor, map[string]string{"name": "Jazz"}))
	path := "/api/v1/people/" + artist.ID.String()
	description := "/api/v1/genres/" + genre.ID.String() + "/description"
	for _, route := range []string{path + "/profile", description} {
		for token, want := range map[string]int{"": 401, contributor: 403} {
			if got := h.do("PUT", route, token, nil).StatusCode; got != want {
				t.Fatalf("%s = %d, want %d", route, got, want)
			}
		}
	}
	save := func(body any, want int) {
		t.Helper()
		if got := h.do("PUT", path+"/profile", admin, body).StatusCode; got != want {
			t.Fatalf("save = %d, want %d", got, want)
		}
	}
	data := map[string]any{
		"bio": " Bio ", "nicknames": []string{"A", " a ", "B"},
		"birth_date": "1900-03", "death_date": "1970",
		"photo": testutil.SolidPNG(t, 64, 64, testutil.Opaque),
	}
	save(data, 200)
	delete(data, "photo")
	save(data, 200)
	for _, date := range []string{"1900-02-29", "1971", "1900-13", "00"} {
		save(map[string]string{"birth_date": date, "death_date": "1970"}, 422)
	}
	save(map[string]any{"photo": []byte("bad")}, 422)
	if res := h.doRaw("PUT", path+"/profile", admin, "application/json", []byte("null")); res.StatusCode != http.StatusBadRequest {
		t.Fatalf("null profile returned %d", res.StatusCode)
	}
	p := decode[store.Person](t, h.do("GET", "/api/v1/people/by-slug/"+artist.Slug, "", nil))
	if p.Bio != "Bio" || len(p.Nicknames) != 2 || p.BirthDate != "1900-03" || p.DeathDate != "1970" || p.PhotoUpdatedAt == nil {
		t.Fatalf("profile: %+v", p)
	}
	if res := h.do("GET", path+"/photo", "", nil); res.Header.Get("Content-Type") != "image/jpeg" {
		t.Fatal("missing photo")
	}
	save(map[string]string{"photo": "", "birth_date": "1904-02-29", "death_date": "1904"}, 200)
	if h.do("GET", path+"/photo", "", nil).StatusCode != http.StatusNotFound {
		t.Fatal("photo not cleared")
	}
	readDescription := func(want string) {
		t.Helper()
		body := decode[map[string]string](t, h.do("GET", description, "", nil))
		if got, ok := body["description"]; !ok || got != want {
			t.Fatalf("description: %v, want %q", body, want)
		}
	}
	readDescription("")
	if h.do("PUT", description, admin, map[string]string{"description": " Music "}).StatusCode != http.StatusNoContent {
		t.Fatal("description refused")
	}
	readDescription("Music")
	genres := decode[struct {
		Data []map[string]any `json:"data"`
	}](t, h.do("GET", "/api/v1/genres", "", nil))
	if len(genres.Data) != 1 || genres.Data[0]["id"] != genre.ID.String() {
		t.Fatalf("genres: %+v", genres)
	}
	if _, ok := genres.Data[0]["description"]; ok {
		t.Fatal("genre directory included the description")
	}
	if res := h.do("GET", "/api/v1/genres/"+artist.ID.String()+"/description", "", nil); res.StatusCode != http.StatusNotFound {
		t.Fatalf("missing genre returned %d", res.StatusCode)
	}
}
