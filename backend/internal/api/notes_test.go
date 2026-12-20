package api_test

import (
	"net/http"
	"testing"

	"github.com/christos/lyrics/backend/internal/store"
)

func TestPersonalNotes(t *testing.T) {
	h := newHarness(t)
	user, token := h.userAndToken("notes@example.com", store.RoleUser)
	other, second := h.userAndToken("other@example.com", store.RoleAdmin)
	id := h.seedSong(nil, "My song")
	path := "/api/v1/users/" + user.ID.String() + "/notes"
	item := path + "/" + id
	request := func(method, url, bearer, body string, want int) *http.Response {
		t.Helper()
		var payload any
		if method == "PUT" {
			payload = map[string]string{"body": body}
		}
		r := h.do(method, url, bearer, payload)
		if r.StatusCode != want {
			t.Fatalf("%s %s: got %d want %d", method, url, r.StatusCode, want)
		}
		return r
	}
	request("GET", path, "", "", 401)
	request("PUT", item, token, "  ", 422)
	request("PUT", item, token, "  My key  ", 204)
	for _, method := range []string{"GET", "PUT", "DELETE"} {
		url := item
		if method == "GET" {
			url = path
		}
		request(method, url, second, "stolen", 403)
	}
	otherPath := "/api/v1/users/" + other.ID.String() + "/notes"
	request("PUT", otherPath+"/"+id, second, "Different key", 204)
	list := func() []store.PersonalNote {
		r := request("GET", path, token, "", 200)
		if r.Header.Get("Cache-Control") != "private, no-store" {
			t.Fatal("cacheable notes")
		}
		return decode[[]store.PersonalNote](t, r)
	}
	notes := list()
	if len(notes) != 1 || notes[0].Body != "My key" || notes[0].Title != "My song" {
		t.Fatalf("notes: %+v", notes)
	}
	public := decode[store.Song](t, request("GET", "/api/v1/songs/"+id, "", "", 200))
	if public.Notes != nil {
		t.Fatal("private note leaked into the public catalog")
	}
	slug := path + "/" + notes[0].Slug
	request("PUT", slug, token, "Updated", 204)
	if n := list(); len(n) != 1 || n[0].Body != "Updated" {
		t.Fatalf("update: %+v", n)
	}
	request("DELETE", slug, token, "", 204)
	request("DELETE", item, token, "", 204)
	if n := list(); n == nil || len(n) != 0 {
		t.Fatalf("delete: %+v", n)
	}
	if n := decode[[]store.PersonalNote](t, request("GET", otherPath, second, "", 200)); len(n) != 1 || n[0].Body != "Different key" {
		t.Fatalf("other: %+v", n)
	}
}
