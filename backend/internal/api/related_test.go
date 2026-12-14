package api_test

import (
	"net/http"
	"testing"

	"github.com/google/uuid"

	"github.com/christos/lyrics/backend/internal/store"
)

func TestRelatedSongs(t *testing.T) {
	h := newHarness(t)
	composer := h.seedPerson("Composer")
	singer := h.seedPerson("Singer")
	writer := h.seedPerson("Writer")
	genres := make([]uuid.UUID, 0, 2)
	for _, name := range []string{"Rock", "Pop"} {
		g, err := h.store.CreateGenre(t.Context(), name)
		if err != nil {
			t.Fatal(err)
		}
		genres = append(genres, g.ID)
	}
	music := store.Credit{PersonID: composer.ID, Role: store.CreditComposer}
	lyrics := store.Credit{PersonID: writer.ID, Role: store.CreditLyricist}
	double := store.Credit{PersonID: composer.ID, Role: store.CreditLyricist, Position: 1}
	add := func(title string, year int, credits []store.Credit, performs bool, ids []uuid.UUID) *store.Song {
		t.Helper()
		in := store.SongInput{Title: title, Language: "en", Lyrics: "words", Credits: credits, GenreIDs: ids}
		if year != 0 {
			in.Recordings = []store.RecordingInput{{ReleaseYear: &year, IsFirst: true}}
		}
		if performs {
			for range 2 {
				in.Recordings = append(in.Recordings, store.RecordingInput{Performers: []store.RecordingPerformer{{PersonID: singer.ID}}})
			}
		}
		song, err := h.store.CreateSong(t.Context(), in, uuid.Nil)
		if err != nil {
			t.Fatal(err)
		}
		return song
	}
	source := add("Source", 1960, []store.Credit{music, lyrics, double}, true, genres)
	read := func(ref string) []store.RelatedSong {
		t.Helper()
		resp := h.do("GET", "/api/v1/songs/"+ref, "", nil)
		if resp.StatusCode != http.StatusOK {
			t.Fatalf("status %d", resp.StatusCode)
		}
		return decode[struct {
			Related []store.RelatedSong `json:"related"`
		}](t, resp).Related
	}
	add("Unrelated", 1960, nil, false, nil)
	if got := read(source.Slug); len(got) != 0 {
		t.Fatalf("unrelated: %+v", got)
	}
	add("Composer twice", 1950, []store.Credit{music, double}, false, nil)
	add("Singer twice", 1960, nil, true, nil)
	add("Lyricist", 1960, []store.Credit{lyrics}, false, nil)
	add("Combined", 1970, []store.Credit{lyrics}, true, nil)
	add("Far", 1980, nil, false, genres)
	add("Near B", 1961, nil, false, genres[:1])
	add("Near A", 1959, nil, false, genres[:1])
	add("Undated", 0, nil, false, genres)
	want := []struct{ title, kind string }{{"Combined", "performer"}, {"Composer twice", "composer"}, {"Singer twice", "performer"}, {"Lyricist", "lyricist"}, {"Near A", "genre"}, {"Near B", "genre"}}
	for _, ref := range []string{source.ID.String(), source.Slug} {
		got := read(ref)
		if len(got) != len(want) {
			t.Fatalf("unexpected results: %+v", got)
		}
		for i, w := range want {
			if got[i].Title != w.title || got[i].Match != w.kind || got[i].Slug == "" || got[i].Name == "" {
				t.Fatalf("at %d want %+v, got %+v", i, w, got)
			}
		}
	}
}
