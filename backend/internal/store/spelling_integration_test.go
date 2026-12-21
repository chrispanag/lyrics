package store_test

import (
	"slices"
	"strings"
	"testing"

	"github.com/google/uuid"

	"github.com/christos/lyrics/backend/internal/store"
	"github.com/christos/lyrics/backend/internal/testutil"
)

func TestSearchImperfectQueries(t *testing.T) {
	st := testutil.NewStore(t)
	ctx := t.Context()
	songs := seedCatalog(t, st)
	add := func(title, name, lyrics string) {
		t.Helper()
		p, err := st.UpsertPerson(ctx, name)
		if err != nil {
			t.Fatal(err)
		}
		_, err = st.CreateSong(ctx, store.SongInput{
			Title: title, Language: "el", Lyrics: lyrics,
			Credits: []store.Credit{{PersonID: p.ID, Role: store.CreditComposer}},
		}, uuid.Nil)
		if err != nil {
			t.Fatal(err)
		}
	}
	const sunday = "Συννεφιασμένη Κυριακή"
	const paper = "Χάρτινο το Φεγγαράκι"
	add(sunday, "Βασίλης Τσιτσάνης", "μοιάζεις με την καρδιά μου")
	add(paper, "Μάνος Χατζιδάκις", "ψεύτικος ο ντουνιάς")
	add("Hallelujah", "Leonard Cohen", "there was a secret chord")
	add("Αλλού", "Βασίλης Τσιτσάνης", "άλλα λόγια")
	add("Κυριακή", "Μάνος Χατζιδάκις", "μια μέρα")
	add("Left Hand", "Nick Cave", "different words")
	add("Arms", "Someone", "unrelated")
	add("Elsewhere", "Elsewhere", "secret words far from the final chord")

	for _, tc := range []struct {
		query, want, highlight string
	}{
		{"thalassa", songs["sea"].Title, "θάλασσας"},
		{"thalasa platia", songs["sea"].Title, ""},
		{"ualassa", songs["sea"].Title, ""},
		{"thala πλα", songs["sea"].Title, ""},
		{"dalaras θαλασα", songs["sea"].Title, ""},
		{"ΘΑΛΑΣΣΑ ntalaras", songs["sea"].Title, ""},
		{"αγαπη κοιματε", songs["sea"].Title, "κοιμάται"},
		{"agaph moy koimatai", songs["sea"].Title, "κοιμάται"},
		{"theodwrakhs thalassa", songs["sea"].Title, ""},
		{"συν κυρ", sunday, ""},
		{"συνεφιασμενη", sunday, ""},
		{"sinnefiasmeni kiriaki", sunday, ""},
		{"synnefiasmenh", sunday, ""},
		{"synnefiasmenh kyriakh", sunday, ""},
		{"tsitsanis kiriaki", sunday, ""},
		{"τσιτσανης κυριακι", sunday, ""},
		{"κυριακη τσιτσαηνης", sunday, ""},
		{"tsitsanis καρδια", sunday, "καρδιά"},
		{"μοιαζεις με τη χαμενη καρδια", sunday, "καρδιά"},
		{"xartino feggaraki", paper, ""},
		{"χατζηδακης χαρτινο", paper, ""},
		{"nik cave arms", "Into My Arms", ""},
		{"arms cave", "Into My Arms", ""},
		{"cohen haleluja", "Hallelujah", ""},
		{"secret cord", "Hallelujah", "chord"},
		{"secret chord", "Hallelujah", "chord"},
	} {
		t.Run(tc.query, func(t *testing.T) {
			got, _, err := st.ListSongs(t.Context(), store.SongFilter{Query: tc.query})
			if err != nil {
				t.Fatal(err)
			}
			if len(got) == 0 || got[0].Title != tc.want {
				t.Fatalf("got %v, want %q first", titles(got), tc.want)
			}
			if tc.highlight != "" && (got[0].Snippet == nil || !strings.Contains(*got[0].Snippet, store.SnippetStartSel+tc.highlight+store.SnippetStopSel)) {
				t.Errorf("missing highlight for %q in %v", tc.highlight, got[0].Snippet)
			}
		})
	}
	for _, query := range []string{"nik cave dreams", "ntalaras κυριακη", "zzzzz", "χατζηδακης", "nik cavw"} {
		got, _, err := st.ListSongs(ctx, store.SongFilter{Query: query})
		if err != nil {
			t.Fatal(err)
		}
		if query == "χατζηδακης" {
			if len(got) != 2 || slices.Contains(titles(got), songs["sea"].Title) {
				t.Errorf("wrong composer in %v", titles(got))
			}
		} else if len(got) != 0 {
			t.Errorf("%q matched %v", query, titles(got))
		}
	}
}

func TestSearchTitlePriority(t *testing.T) {
	st := testutil.NewStore(t)
	ctx := t.Context()
	mustSongWithLyrics(t, st, "Another Night", strings.Repeat("night ", 50))
	mustSong(t, st, "Night Falls")
	mustSong(t, st, "Night")
	mustSong(t, st, "Knight")
	_, err := st.CreateSong(ctx, store.SongInput{Title: "Evening", AltTitle: ptr("Night"), Language: "en"}, uuid.Nil)
	if err != nil {
		t.Fatal(err)
	}
	got, total, err := st.ListSongs(ctx, store.SongFilter{Query: "night", Limit: 3})
	if err != nil {
		t.Fatal(err)
	}
	if total != 5 || !slices.Equal(titles(got), []string{"Night", "Evening", "Night Falls"}) {
		t.Errorf("total %d, first page %v", total, titles(got))
	}
	got, total, err = st.ListSongs(ctx, store.SongFilter{Query: "night", Limit: 3, Offset: 3})
	if err != nil {
		t.Fatal(err)
	}
	if total != 5 || !slices.Equal(titles(got), []string{"Another Night", "Knight"}) {
		t.Errorf("total %d, second page %v", total, titles(got))
	}
}

func TestSearchSpellingsRespectEditsAndFilters(t *testing.T) {
	st := testutil.NewStore(t)
	songs := seedCatalog(t, st)
	ctx := t.Context()
	check := func(query string, want int) {
		t.Helper()
		got, total, err := st.ListSongs(ctx, store.SongFilter{Query: query, GenreSlug: "entechno"})
		if err != nil || total != want || len(got) != want {
			t.Fatalf("%q: %v total=%d err=%v, want %d", query, titles(got), total, err, want)
		}
	}
	check("thalassa", 1)
	performer := songs["sea"].Recordings[0].Performers[0].PersonID
	if _, err := st.UpdatePerson(ctx, performer, "Χάρις Αλεξίου"); err != nil {
		t.Fatal(err)
	}
	check("dalaras", 0)
	check("alexiou", 1)
	check("alexiou θαλασσα", 1)
}

func TestSearchGreeklishTitlePriority(t *testing.T) {
	st := testutil.NewStore(t)
	mustSong(t, st, "Αχ Θάλασσα")
	mustSong(t, st, "Θάλασσα Πλατιά")
	mustSong(t, st, "Θάλασσα")
	mustSongWithLyrics(t, st, "Αλλού", strings.Repeat("θάλασσα ", 20))
	for _, q := range []string{"θαλασσα", "thalasa", "thalassa"} {
		got, _, err := st.ListSongs(t.Context(), store.SongFilter{Query: q})
		if err != nil {
			t.Fatal(err)
		}
		want := []string{"Θάλασσα", "Θάλασσα Πλατιά", "Αχ Θάλασσα", "Αλλού"}
		if !slices.Equal(titles(got), want) {
			t.Errorf("%q ranked %v, want %v", q, titles(got), want)
		}
	}
}

func TestSearchOnlyRelaxesAnEmptyResult(t *testing.T) {
	st := testutil.NewStore(t)
	mustSongWithLyrics(t, st, "Only a fragment", "there was a secret chord")
	mustSongWithLyrics(t, st, "All the words", "there was a secret chord yesterday")
	got, total, err := st.ListSongs(t.Context(), store.SongFilter{Query: "there was a secret chord yesterday", Offset: 1})
	if err != nil || total != 1 || len(got) != 0 {
		t.Errorf("empty page must not relax a successful query: %v total=%d err=%v", titles(got), total, err)
	}
}

func TestSearchCardsDistinguishEnglishLyricWords(t *testing.T) {
	st := testutil.NewStore(t)
	mustSongWithLyrics(t, st, "Different meaning", "a good day")
	wanted := mustSongWithLyrics(t, st, "The correct lyric", "an interventionist God")
	cards, total, err := st.ListSongCards(t.Context(), store.SongFilter{Query: "god"})
	if err != nil || total != 1 || len(cards) != 1 || cards[0].ID != wanted.ID {
		t.Fatalf("god should not match good in lyrics: %v total=%d err=%v", cards, total, err)
	}
}
