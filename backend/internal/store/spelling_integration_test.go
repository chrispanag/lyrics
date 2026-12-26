package store_test

import (
	"slices"
	"strings"
	"testing"

	"github.com/google/uuid"

	"github.com/christos/lyrics/backend/internal/store"
	"github.com/christos/lyrics/backend/internal/testutil"
)

func TestGreeklishPrefixesNarrowResults(t *testing.T) {
	st := testutil.NewStore(t)
	const target = "Φραγκοσυριανή"
	// More than 16 spellings sort before the title, even at "fra".
	crowded := make([]string, 0, 24)
	for i := range 24 {
		crowded = append(crowded, "φραδ"+string(rune('α'+i)))
	}
	mustSongWithLyrics(t, st, "Σπάνιες λέξεις", strings.Join(crowded, " "))
	mustSong(t, st, target)
	mustSong(t, st, "Φροντίδα")
	mustSong(t, st, "Φεύγω")
	mustSong(t, st, "Free")
	mustSongWithLyrics(t, st, "Στίχος", "μια φραγκοσυριανή")
	previous := map[uuid.UUID]bool{}
	const typed = "fragkosyriani"
	wantCounts := []int{6, 5, 3, 2}
	for i := range len(typed) {
		q := typed[:i+1]
		got, total, err := st.ListSongs(t.Context(), store.SongFilter{Query: q, Limit: 50})
		if err != nil || len(got) != total || !slices.Contains(titles(got), target) {
			t.Fatalf("%q: got %v total=%d err=%v, want %s", q, titles(got), total, err, target)
		}
		if i < len(wantCounts) && total != wantCounts[i] {
			t.Errorf("%q: got %v, want %d matches", q, titles(got), wantCounts[i])
		}
		current := make(map[uuid.UUID]bool)
		for _, song := range got {
			if q != "f" && !previous[song.ID] {
				t.Errorf("%q introduced %q", q, song.Title)
			}
			current[song.ID] = true
		}
		previous = current
		cards, count, err := st.ListSongCards(t.Context(), store.SongFilter{Query: q, Limit: 6})
		if err != nil || count != total || !slices.ContainsFunc(cards, func(c store.SongCard) bool { return c.Title == target }) {
			t.Errorf("%q: missing %s in quick search, cards=%v total=%d err=%v", q, target, cards, count, err)
		}
	}
}

func TestGreeklishDigraphs(t *testing.T) {
	st := testutil.NewStore(t)
	mustSong(t, st, "Νταλίκα")
	mustSong(t, st, "Μπλε")
	mustSong(t, st, "Χάρτινο")
	mustSong(t, st, "Φεγγάρι")
	mustSong(t, st, "Ξενιτιά")
	mustSong(t, st, "Αιγαίο")
	mustSong(t, st, "Μαχαίρι")
	mustSong(t, st, "Οικογένεια")
	mustSong(t, st, "Είσαι")
	mustSong(t, st, "Δρόμος")
	for _, tc := range []struct{ typed, title string }{
		{"nta", "Νταλίκα"},
		{"mpl", "Μπλε"},
		{"cha", "Χάρτινο"},
		{"feggari", "Φεγγάρι"},
		{"ksenitia", "Ξενιτιά"},
		{"aigaio", "Αιγαίο"},
		{"machairi", "Μαχαίρι"},
		{"oikogeneia", "Οικογένεια"},
		{"eisai", "Είσαι"},
	} {
		for i := range len(tc.typed) {
			q := tc.typed[:i+1]
			got, _, err := st.ListSongs(t.Context(), store.SongFilter{Query: q})
			if err != nil || !slices.Contains(titles(got), tc.title) {
				t.Errorf("%q: got %v err=%v, want %s", q, titles(got), err, tc.title)
			}
			if q == "n" && slices.Contains(titles(got), "Δρόμος") {
				t.Error("unfinished nt should not include unrelated δ words")
			}
		}
	}
}

func TestGreeklishPrefixFollowsEdits(t *testing.T) {
	st := testutil.NewStore(t)
	mustSong(t, st, "Love")
	mustSong(t, st, "Lone")
	check := func() {
		t.Helper()
		got, total, err := st.ListSongs(t.Context(), store.SongFilter{Query: "love"})
		if err != nil || total != 2 || !slices.Contains(titles(got), "Lone") {
			t.Errorf("got %v total=%d err=%v, want the English spelling correction", titles(got), total, err)
		}
	}
	check()
	song := mustSong(t, st, "Λόβε")
	if _, err := st.UpdateSong(t.Context(), song.ID, store.SongInput{Title: "Άλλο", Language: "el"}, uuid.Nil); err != nil {
		t.Fatal(err)
	}
	check()
}

func TestGreeklishPrefixBeforeTypos(t *testing.T) {
	st := testutil.NewStore(t)
	mustSong(t, st, "Φραγκοσυριανή")
	_, err := st.CreateSong(t.Context(), store.SongInput{Title: "Φραδκ", Language: "en"}, uuid.Nil)
	if err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		filter store.SongFilter
		title  string
	}{
		{store.SongFilter{Query: "FRAGK"}, "Φραγκοσυριανή"},
		{store.SongFilter{Query: "fragk", Language: "en"}, "Φραδκ"},
	} {
		got, total, err := st.ListSongs(t.Context(), tc.filter)
		if err != nil || total != 1 || len(got) != 1 || got[0].Title != tc.title {
			t.Errorf("%+v: got %v total=%d err=%v, want %s", tc.filter, titles(got), total, err, tc.title)
		}
		tc.filter.Offset = 1
		cards, count, err := st.ListSongCards(t.Context(), tc.filter)
		if err != nil || count != 1 || len(cards) != 0 {
			t.Errorf("%+v: got %v total=%d err=%v, want empty second page", tc.filter, cards, count, err)
		}
	}
}

func TestGreeklishPrefixAcrossFields(t *testing.T) {
	st := testutil.NewStore(t)
	mustSongWithLyrics(t, st, "Νταλίκα", "μια φραγκοσυριανή")
	mustSongWithLyrics(t, st, "Να με θυμάσαι", "φροντίδα")
	for _, q := range []string{"d fr", "da fra", "nt fra", "Ντα fr"} {
		got, total, err := st.ListSongs(t.Context(), store.SongFilter{Query: q})
		if err != nil || total != 1 || len(got) != 1 || got[0].Title != "Νταλίκα" ||
			got[0].Snippet == nil || !strings.Contains(*got[0].Snippet, "⟦φραγκοσυριανή⟧") {
			t.Errorf("%q: got %v total=%d err=%v, want Νταλίκα with highlighted lyric", q, titles(got), total, err)
		}
	}
}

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

func TestSearchCardsDistinguishEnglishLyricWords(t *testing.T) {
	st := testutil.NewStore(t)
	mustSongWithLyrics(t, st, "Different meaning", "a good day")
	wanted := mustSongWithLyrics(t, st, "The correct lyric", "an interventionist God")
	cards, total, err := st.ListSongCards(t.Context(), store.SongFilter{Query: "god"})
	if err != nil || total != 1 || len(cards) != 1 || cards[0].ID != wanted.ID {
		t.Fatalf("god should not match good in lyrics: %v total=%d err=%v", cards, total, err)
	}
}

func TestReconcileSearchWords(t *testing.T) {
	st := testutil.NewStore(t)
	ctx := t.Context()
	mustSongWithLyrics(t, st, "Φεγγάρι", "Shared sunshine")
	old := mustSongWithLyrics(t, st, "Discarded", "Shared")
	if err := st.DeleteSong(ctx, old.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := st.Pool().Exec(ctx, "DELETE FROM search_words WHERE word='sunshine'"); err != nil {
		t.Fatal(err)
	}
	tx, err := st.Pool().Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, "LOCK TABLE songs IN ROW EXCLUSIVE MODE"); err != nil {
		t.Fatal(err)
	}
	if _, _, err := st.ReconcileSearchWords(ctx); err == nil {
		t.Fatal("expected maintenance to skip a busy catalog")
	}
	if err := tx.Rollback(ctx); err != nil {
		t.Fatal(err)
	}
	if add, drop, err := st.ReconcileSearchWords(ctx); err != nil || add != 1 || drop < 1 {
		t.Fatalf("first pass: added %d removed %d err %v", add, drop, err)
	}
	var words []string
	if err := st.Pool().QueryRow(ctx, "SELECT array_agg(word ORDER BY word COLLATE \"C\") FROM search_words").Scan(&words); err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(words, []string{"shared", "sunshine", "φεγγαρι"}) {
		t.Fatal(words)
	}
	if add, drop, err := st.ReconcileSearchWords(ctx); err != nil || add != 0 || drop != 0 {
		t.Fatalf("second pass: %d %d %v", add, drop, err)
	}
}
