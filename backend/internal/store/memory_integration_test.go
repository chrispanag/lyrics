package store_test

import (
	"slices"
	"strings"
	"testing"

	"github.com/google/uuid"

	"github.com/christos/lyrics/backend/internal/store"
	"github.com/christos/lyrics/backend/internal/testutil"
)

func TestMemorySearchPages(t *testing.T) {
	st := testutil.NewStore(t)
	mustSongWithLyrics(t, st, "Only a fragment", "there was a secret chord")
	mustSongWithLyrics(t, st, "All the words", "there was a secret chord yesterday")
	// The same two matches must participate in all orders. In particular
	// a page beyond both still needs a count with the same relaxed predicate.
	for _, order := range []store.SongSort{store.SortRelevance, store.SortTitle, store.SortNewest, store.SortOldest, store.SortPopularity} {
		for offset := range 3 {
			f := store.SongFilter{Query: "there was a secret chord yesterday", Sort: order, Offset: offset, Limit: 1}
			got, total, err := st.ListSongs(t.Context(), f)
			if err != nil || total != 2 || len(got) != min(1, 2-offset) {
				t.Fatalf("%s offset %d: %v total=%d err=%v", order, offset, titles(got), total, err)
			}
			cards, count, err := st.ListSongCards(t.Context(), f)
			if err != nil || count != total || len(cards) != len(got) {
				t.Fatalf("%s offset %d: %v total=%d err=%v", order, offset, cards, count, err)
			}
			if offset == 2 {
				continue
			}
			want := []string{"All the words", "Only a fragment"}[offset]
			if order == store.SortOldest {
				want = []string{"Only a fragment", "All the words"}[offset]
			}
			if got[0].Title != want || cards[0].Title != want || got[0].Score == nil || cards[0].Snippet == nil || !strings.Contains(*cards[0].Snippet, "⟦chord⟧") {
				t.Errorf("%s offset %d: got %v and %v, want %s with score and highlighted chord", order, offset, titles(got), cards, want)
			}
		}
	}
}

func TestMemorySearchCreditsAndLyrics(t *testing.T) {
	st := testutil.NewStore(t)
	ctx := t.Context()
	person, err := st.UpsertPerson(ctx, "Γιώργος Νταλάρας")
	if err != nil {
		t.Fatal(err)
	}
	add := func(title, lyrics string, singer, writer bool) {
		t.Helper()
		in := store.SongInput{Title: title, Lyrics: lyrics, Language: "el"}
		if singer {
			// A later recording must count too.
			in.Recordings = []store.RecordingInput{{IsFirst: true}, {Performers: []store.RecordingPerformer{{PersonID: person.ID}}}}
		}
		if writer {
			in.Credits = []store.Credit{{PersonID: person.ID, Role: store.CreditComposer}}
		}
		if _, err := st.CreateSong(ctx, in, uuid.Nil); err != nil {
			t.Fatal(err)
		}
	}
	const target = "Συννεφιασμένη Κυριακή"
	add(target, "μοιάζεις με την καρδιά μου", true, false)
	add("Άλλη Κυριακή", "μοιάζεις με την καρδιά μου", false, true)
	add("Αλλού", "νταλάρας κυριακή μοιάζεις καρδιά", false, false)
	add("Κυριακή αλλιώς", "καρδιά", false, false)
	for _, q := range []string{"νταλαρας κυριακη μοιαζεις καρδια", "καρδια kiriaki dalaras μοιαζεις"} {
		got, total, err := st.ListSongs(ctx, store.SongFilter{Query: q})
		want := []string{target, "Άλλη Κυριακή", "Αλλού"}
		if err != nil || total != len(want) || !slices.Equal(titles(got), want) {
			t.Errorf("%s: got %v total=%d err=%v, want %v", q, titles(got), total, err, want)
		}
	}
	// A whole-query lyric hit should not hide a much stronger partial.
	add("Όλες οι λέξεις", "νταλάρας μακριά από την κυριακή χωρίς όνειρα και μια καρδιά", false, false)
	q := "νταλαρας κυριακη ονειρα καρδια"
	got, total, err := st.ListSongs(ctx, store.SongFilter{Query: q})
	if err != nil || total != 4 || len(got) != 4 || got[0].Title != target {
		t.Fatalf("got %v total=%d err=%v, want %s first", titles(got), total, err, target)
	}
	if got[0].Snippet == nil || !strings.Contains(*got[0].Snippet, "⟦καρδιά⟧") {
		t.Error("partial match lost the remembered lyric")
	}
	cards, count, err := st.ListSongCards(ctx, store.SongFilter{Query: q, PerformerID: &person.ID})
	if err != nil || count != 1 || len(cards) != 1 || cards[0].Title != target {
		t.Fatalf("performer filter: %v total=%d err=%v", cards, count, err)
	}
}

func TestMemorySearchPartialProximity(t *testing.T) {
	st := testutil.NewStore(t)
	mustSongWithLyrics(t, st, "Apart Again", "winter "+strings.Repeat("wind ", 40)+"river silent")
	mustSongWithLyrics(t, st, "Together Again", strings.Repeat("wind ", 80)+"silent winter river")
	f := store.SongFilter{Query: "winter river silent nowhere"}
	got, total, err := st.ListSongs(t.Context(), f)
	if err != nil || total != 2 || len(got) != 2 || got[0].Title != "Together Again" ||
		got[0].Score == nil || got[1].Score == nil || *got[0].Score <= *got[1].Score {
		t.Fatalf("got %v total=%d err=%v, want the close lyric match to score higher", titles(got), total, err)
	}
	// A title clue should not favor the scattered words nearer the start.
	f.Query = "again river winter nowhere"
	f.Limit = 1
	cards, count, err := st.ListSongCards(t.Context(), f)
	if err != nil || count != total || len(cards) != 1 || cards[0].Title != "Together Again" {
		t.Fatalf("got %v total=%d err=%v, want the close lyric match on page one", cards, count, err)
	}
}

func TestMemorySearchWordFrequency(t *testing.T) {
	st := testutil.NewStore(t)
	ctx := t.Context()
	// Repeating a word many times in one document must not make it common.
	mustSongWithLyrics(t, st, "Zebra", "moonlight "+strings.Repeat("lavender ", 30))
	mustSongWithLyrics(t, st, "Apple", "moonlight darling")
	check := func(want string) {
		t.Helper()
		got, total, err := st.ListSongs(ctx, store.SongFilter{Query: "moonlight darling lavender", Language: "el"})
		if err != nil || total != 2 || len(got) != 2 || got[0].Title != want || got[0].Score == nil || got[1].Score == nil || *got[0].Score <= *got[1].Score {
			t.Fatalf("got %v total=%d err=%v, want %s to score higher", titles(got), total, err, want)
		}
	}
	// The other language still contributes to catalog-wide document counts.
	o, err := st.CreateSong(ctx, store.SongInput{Title: "Elsewhere", Language: "en", Lyrics: "darling"}, uuid.Nil)
	if err != nil {
		t.Fatal(err)
	}
	check("Zebra")
	_, err = st.UpdateSong(ctx, o.ID, store.SongInput{Title: "Elsewhere", Language: "en", Lyrics: "lavender"}, uuid.Nil)
	if err != nil {
		t.Fatal(err)
	}
	check("Apple")
}

func TestMemorySearchDistinctiveTitleWord(t *testing.T) {
	st := testutil.NewStore(t)
	mustSongWithLyrics(t, st, "Darling", "zephyr")
	mustSongWithLyrics(t, st, "Zephyr", "darling")
	mustSongWithLyrics(t, st, "Other", "darling")
	mustSong(t, st, "Darling Zephyr")
	got, total, err := st.ListSongs(t.Context(), store.SongFilter{Query: "darling zephyr"})
	want := []string{"Darling Zephyr", "Zephyr", "Darling"}
	if err != nil || total != len(want) || !slices.Equal(titles(got), want) {
		t.Fatalf("got %v total=%d err=%v, want %v", titles(got), total, err, want)
	}
}

func TestMemorySearchCoverage(t *testing.T) {
	st := testutil.NewStore(t)
	mustSongWithLyrics(t, st, "Traveler", "winter river silent velvet crossing lantern garden forest violet and the θάλασσα")
	for _, tc := range []struct {
		q    string
		want int
	}{
		{"winter nowhere", 0},
		{"winter river nowhere", 1},
		{"winter and nowhere", 0},
		{"winter WINTER nowhere", 0},
		{"winter wint nowhere", 0},
		{"θάλασσα θαλασσα nowhere", 0},
		{"θαλασσα thalassa nowhere", 0},
		{"θαλασσα ualassa nowhere", 0},
		{"ualassa θαλασσα nowhere", 0},
		{"thala θαλασσα nowhere", 0},
		{"ualassa river nowhere", 1},
		{"θαλασσα ualassa river nowhere", 1},
		{"and the nowhere", 0},
		{"winter river silent nowhere", 1},
		{"winter river silnet nowhere", 1},
		{"winter river absent nowhere", 0},
		{"winter river silent velvet nowhere", 1},
		{"winter river silent velvet absent nowhere", 0},
		{"winter river silent velvet crossing lantern absent nowhere", 1},
		{"winter river silent velvet crossing yellow absent nowhere", 0},
		{"winter river silent velvet crossing lantern garden forest violet absent nowhere yellow", 1},
		{"winter river silent velvet crossing lantern garden forest violet absent nowhere yellow purple", 0},
	} {
		t.Run(tc.q, func(t *testing.T) {
			got, total, err := st.ListSongs(t.Context(), store.SongFilter{Query: tc.q})
			if err != nil || total != tc.want || len(got) != tc.want {
				t.Errorf("got %v total=%d err=%v, want %d", titles(got), total, err, tc.want)
			}
		})
	}
}
