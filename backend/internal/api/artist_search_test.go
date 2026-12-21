package api_test

import (
	"net/url"
	"testing"

	"github.com/google/uuid"

	"github.com/christos/lyrics/backend/internal/httpx"
	"github.com/christos/lyrics/backend/internal/store"
)

func TestArtistSearch(t *testing.T) {
	h := newHarness(t)
	ctx := t.Context()
	add := func(name string) *store.Person {
		t.Helper()
		p, err := h.store.UpsertPerson(ctx, name)
		if err != nil {
			t.Fatal(err)
		}
		return p
	}
	artist := add("Βασίλης Τσιτσάνης")
	_, err := h.store.UpdateArtistProfile(ctx, artist.ID, store.ArtistProfile{Nicknames: []string{"Μικρός Μάγος", "Golden Voice"}}, nil)
	if err != nil {
		t.Fatal(err)
	}
	write := func(p *store.Person, title string) {
		t.Helper()
		_, err := h.store.CreateSong(ctx, store.SongInput{
			Title: title, Language: "el", Lyrics: "Καλημέρα",
			Credits:    []store.Credit{{PersonID: p.ID, Role: store.CreditComposer}},
			Recordings: []store.RecordingInput{{IsFirst: true}, {Performers: []store.RecordingPerformer{{PersonID: p.ID}}}},
		}, uuid.Nil)
		if err != nil {
			t.Fatal(err)
		}
	}
	write(artist, "Πρωί")
	write(artist, "Βράδυ")
	add("Uncredited Τσιτσάνης")

	people := func(q, role string) []store.Person {
		t.Helper()
		resp := h.do("GET", "/api/v1/people?q="+url.QueryEscape(q)+"&role="+role, "", nil)
		return decode[httpx.ListResponse[store.Person]](t, resp).Data
	}
	for _, q := range []string{"τσι", "τσιτ", "τσιτσ", "ΤΣΙΤΣΑΝΗΣ", "tsitsanis", "Τσιτσ Βασ", "μαγο", "Golden Vo"} {
		got := people(q, "performer")
		if len(got) != 1 || got[0].ID != artist.ID || got[0].RoleSongCount != 2 {
			t.Errorf("performer %q: %+v", q, got)
		}
	}
	if got := people("τσιτσ", "lyricist"); len(got) != 0 {
		t.Errorf("role filter ignored: %+v", got)
	}

	type response struct {
		httpx.ListResponse[store.SongCard]
		Artist *store.ArtistMatch `json:"artist"`
	}
	search := func(q, params string) response {
		t.Helper()
		return decode[response](t, h.do("GET", "/api/v1/songs?q="+url.QueryEscape(q)+params, "", nil))
	}
	const card = "&view=card"
	for _, q := range []string{"τσι", "ΤΣΙΤΣΑΝΗΣ", "tsitsanis", "μαγο", "Golden Vo"} {
		got := search(q, card)
		if got.Artist == nil || got.Artist.ID != artist.ID || got.Artist.SongCount != 2 || got.Artist.Slug != artist.Slug {
			t.Errorf("%q: artist %+v", q, got.Artist)
		}
		if q == "Golden Vo" && (len(got.Data) != 0 || got.Meta.Total != 0) {
			t.Errorf("nickname inflated song results: %+v", got)
		}
	}
	for _, params := range []string{"", card + "&offset=1", card + "&language=el", card + "&person=" + artist.ID.String()} {
		if got := search("τσιτσ", params); got.Artist != nil {
			t.Errorf("unexpected artist for %s: %+v", params, got.Artist)
		}
	}
	for _, q := range []string{"τσ", "Μικρός Voice", "τσιτσ πρωι", "itsanis", "τσιτσανηζ", "!!!", "Uncredited"} {
		if got := search(q, card); got.Artist != nil {
			t.Errorf("unexpected artist for %q: %+v", q, got.Artist)
		}
	}
	write(add("Βασίλης Τσιτσάνης Junior"), "Νύχτα")
	if got := search("τσιτσ", card); got.Artist != nil {
		t.Errorf("ambiguous prefix: %+v", got.Artist)
	}
	if got := search("Βασίλης Τσιτσάνης", card); got.Artist == nil || got.Artist.ID != artist.ID {
		t.Errorf("lost exact name: %+v", got.Artist)
	}
}
