package api_test

import (
	"net/http"
	"testing"

	"github.com/google/uuid"

	"github.com/christos/lyrics/backend/internal/store"
)

func TestReleaseYears(t *testing.T) {
	h := newHarness(t)
	read := func() []store.ReleaseYearCount {
		resp := h.do("GET", "/api/v1/release-years", "", nil)
		if resp.StatusCode != http.StatusOK {
			t.Fatalf("status %d", resp.StatusCode)
		}
		return decode[struct {
			Data []store.ReleaseYearCount `json:"data"`
		}](t, resp).Data
	}
	if years := read(); len(years) != 0 {
		t.Fatalf("unexpected years: %v", years)
	}
	for i, year := range []int{1960, 1959, 1960, 0} {
		in := store.SongInput{Title: []string{"A", "B", "C", "D"}[i], Language: "el", Lyrics: "test"}
		if year != 0 {
			later := 1971
			in.Recordings = []store.RecordingInput{{ReleaseYear: &year, IsFirst: true}, {ReleaseYear: &later}}
		}
		if _, err := h.store.CreateSong(t.Context(), in, uuid.Nil); err != nil {
			t.Fatal(err)
		}
	}
	years := read()
	if len(years) != 2 || years[0] != (store.ReleaseYearCount{Year: 1959, SongCount: 1}) || years[1] != (store.ReleaseYearCount{Year: 1960, SongCount: 2}) {
		t.Fatalf("unexpected years: %v", years)
	}
}
