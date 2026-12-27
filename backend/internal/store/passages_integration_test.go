package store_test

import (
	"slices"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/christos/lyrics/backend/internal/store"
	"github.com/christos/lyrics/backend/internal/testutil"
)

func TestLyricPassageLifecycle(t *testing.T) {
	st := testutil.NewStore(t)
	ctx := t.Context()
	const lyrics = "\r\n  Καλημέρα!\r\n \t\r\n[Ρεφρέν]\r\n\r\nΜια θάλασσα\r\nμια αγάπη.\r\n[Verse 2]\r\nΦινάλε"
	song := mustSongWithLyrics(t, st, "Αρχή", lyrics)
	type passage struct {
		Verse, First, Last int
		Chorus             bool
		Body               string
	}
	check := func(want ...passage) {
		t.Helper()
		rows, err := st.Pool().Query(ctx, `
			SELECT verse_no, first_line, last_line, is_chorus, body
			FROM song_lyric_passages WHERE song_id = $1 ORDER BY first_line, last_line`, song.ID)
		if err != nil {
			t.Fatal(err)
		}
		got, err := pgx.CollectRows(rows, pgx.RowToStructByPos[passage])
		if err != nil || !slices.Equal(got, want) {
			t.Fatalf("got %+v err=%v, want %+v", got, err, want)
		}
	}
	check(
		passage{1, 2, 2, false, "  Καλημέρα!"},
		passage{2, 6, 6, true, "Μια θάλασσα"},
		passage{2, 6, 7, true, "Μια θάλασσα\nμια αγάπη."},
		passage{2, 7, 7, true, "μια αγάπη."},
		passage{3, 9, 9, false, "Φινάλε"},
	)
	update := func(body string) {
		t.Helper()
		_, err := st.UpdateSong(ctx, song.ID, store.SongInput{Title: song.Title, Language: "el", Lyrics: body}, uuid.Nil)
		if err != nil {
			t.Fatal(err)
		}
	}
	update(" \n\t")
	check()
	update("Chorus:\nNew ending")
	check(passage{1, 2, 2, true, "New ending"})
	if err := st.DeleteSong(ctx, song.ID); err != nil {
		t.Fatal(err)
	}
	check()
}

func TestLyricChorusDetection(t *testing.T) {
	st := testutil.NewStore(t)
	for _, tc := range []struct {
		body string
		want []int
	}{
		{"Μια καρδιά!\nαλλού\n\nΜΙΑ ΚΑΡΔΙΑ\nεδώ", []int{1, 4}},
		{"stay\nwith me\n\ndifferent\n\nSTAY!\nwith me", []int{1, 2, 6, 7}},
		{"come back\nother words\ncome back", []int{1, 3}},
		{"come back\ncome back\n\noh\n\noh", nil},
		{"[Chorus x2]\nfirst\nsecond\n\nnext", []int{2, 3}},
		{"the chorus returns\nthis is a verse", nil},
	} {
		var got []int
		err := st.Pool().QueryRow(t.Context(), `
			SELECT array_agg(first_line ORDER BY first_line)
			FROM app_lyric_passages($1) WHERE first_line = last_line AND is_chorus`, tc.body).Scan(&got)
		if err != nil || !slices.Equal(got, tc.want) {
			t.Errorf("%q: chorus lines %v err=%v, want %v", tc.body, got, err, tc.want)
		}
	}
}

func TestLyricPassageRanking(t *testing.T) {
	st := testutil.NewStore(t)
	// Oppose alphabetical order. Crossing a verse break must never look
	// like adjacency, even with no other words between the clues.
	mustSongWithLyrics(t, st, "A distant", "winter\n\nriver")
	mustSongWithLyrics(t, st, "B verse", "winter\nriver")
	mustSongWithLyrics(t, st, "C line", "winter "+strings.Repeat("wind ", 10)+"river")
	mustSongWithLyrics(t, st, "D close", "winter river")
	mustSongWithLyrics(t, st, "E chorus", "[Chorus]\nwinter river")
	mustSongWithLyrics(t, st, "F repeated", strings.Repeat("winter river\n\n", 12))
	mustSong(t, st, "Winter River")
	got, total, err := st.ListSongs(t.Context(), store.SongFilter{Query: "winter river"})
	want := []string{"Winter River", "E chorus", "F repeated", "D close", "B verse", "C line", "A distant"}
	if err != nil || total != len(want) || !slices.Equal(titles(got), want) {
		t.Fatalf("got %v total=%d err=%v, want %v", titles(got), total, err, want)
	}
	if *got[1].Score != *got[2].Score {
		t.Errorf("repeating the refrain changed its score: %v vs %v", *got[1].Score, *got[2].Score)
	}
	for _, index := range []int{1, 3, 4, 5, 6} {
		if *got[index-1].Score <= *got[index].Score {
			t.Errorf("expected %q to score higher than %q", got[index-1].Title, got[index].Title)
		}
	}
}

func TestLyricPassageTitleProximity(t *testing.T) {
	st := testutil.NewStore(t)
	mustSongWithLyrics(t, st, "A winter by the river", "other words")
	mustSongWithLyrics(t, st, "Z winter river", "winter\n\nriver")
	got, total, err := st.ListSongs(t.Context(), store.SongFilter{Query: "winter river"})
	if err != nil || total != 2 || len(got) != 2 || got[0].Title != "Z winter river" {
		t.Fatalf("got %v total=%d err=%v", titles(got), total, err)
	}
}

func TestLyricPassageSpelling(t *testing.T) {
	st := testutil.NewStore(t)
	mustSongWithLyrics(t, st, "Song", "[Chorus]\nbright light\n\nbright night")
	for _, query := range []string{"bright night", "brihgt night"} {
		got, _, err := st.ListSongCards(t.Context(), store.SongFilter{Query: query})
		if err != nil || len(got) != 1 || got[0].Snippet == nil {
			t.Fatalf("%q: got %v err=%v", query, got, err)
		}
		if line := *got[0].Snippet; line != "⟦bright⟧ ⟦night⟧" {
			t.Errorf("%q: got %q", query, line)
		}
	}
}

func TestLyricPassageClosestSpan(t *testing.T) {
	st := testutil.NewStore(t)
	mustSongWithLyrics(t, st, "A scattered", strings.Repeat("winter wind wind wind river rain rain rain ", 5))
	mustSongWithLyrics(t, st, "Z close", "winter rain rain rain rain rain winter wind river")
	for _, query := range []string{"river winter", "wind river wint"} {
		got, total, err := st.ListSongs(t.Context(), store.SongFilter{Query: query})
		if err != nil || total != 2 || len(got) != 2 || got[0].Title != "Z close" {
			t.Fatalf("%q: got %v total=%d err=%v", query, titles(got), total, err)
		}
	}
}

func TestLyricPassageAcrossVerses(t *testing.T) {
	st := testutil.NewStore(t)
	mustSongWithLyrics(t, st, "Song", "cold winter\n\nby the river")
	for _, query := range []string{"winter river", "winter nowhere river"} {
		got, _, err := st.ListSongCards(t.Context(), store.SongFilter{Query: query})
		if err != nil || len(got) != 1 || got[0].Snippet == nil {
			t.Fatalf("%q: got %v err=%v", query, got, err)
		}
		if line := *got[0].Snippet; !strings.Contains(line, "⟦winter⟧") || !strings.Contains(line, "⟦river⟧") {
			t.Errorf("%q: got %q", query, line)
		}
	}
}

func TestLyricPassageMixedClues(t *testing.T) {
	st := testutil.NewStore(t)
	ctx := t.Context()
	singer, err := st.UpsertPerson(ctx, "Γιώργος Νταλάρας")
	if err != nil {
		t.Fatal(err)
	}
	for _, in := range []store.SongInput{
		{Title: "Α Κυριακή", Lyrics: "καρδιά\n\nθάλασσα"},
		{Title: "Β Κυριακή", Lyrics: "άλλη καρδιά\n\nμακριά\n\nΜια θάλασσα, μια καρδιά!\nτέλος"},
	} {
		in.Language = "el"
		in.Recordings = []store.RecordingInput{{Performers: []store.RecordingPerformer{{PersonID: singer.ID}}}}
		if _, err := st.CreateSong(ctx, in, uuid.Nil); err != nil {
			t.Fatal(err)
		}
	}
	for _, query := range []string{"kardia κυριακη dalaras thalassa", "dalaras θαλασσα κυριακη καρδια nowhere"} {
		f := store.SongFilter{Query: query, PerformerID: &singer.ID, Limit: 1}
		got, total, err := st.ListSongs(ctx, f)
		if err != nil || total != 2 || len(got) != 1 || got[0].Title != "Β Κυριακή" {
			t.Fatalf("%q: got %v total=%d err=%v", query, titles(got), total, err)
		}
		if got[0].Snippet == nil {
			t.Fatalf("%q: missing snippet", query)
		}
		if *got[0].Snippet != "Μια ⟦θάλασσα⟧, μια ⟦καρδιά⟧!" {
			t.Fatalf("%q: expected only the winning line, got %q", query, *got[0].Snippet)
		}
		for _, order := range []store.SongSort{store.SortRelevance, store.SortTitle} {
			f.Sort = order
			if order == store.SortTitle {
				f.Offset = 1
			}
			cards, count, err := st.ListSongCards(ctx, f)
			if err != nil || count != total || len(cards) != 1 || cards[0].ID != got[0].ID ||
				cards[0].Snippet == nil || *cards[0].Snippet != *got[0].Snippet+"\nτέλος" {
				t.Fatalf("%q %s: got %v total=%d err=%v", query, order, cards, count, err)
			}
			if !cards[0].MatchedTitle || !slices.Equal(cards[0].MatchedCredits, []string{singer.Name}) {
				t.Fatalf("%q %s: missing title or performer alongside passage: %+v", query, order, cards[0])
			}
		}
	}
}

func TestLyricPassageExcerpt(t *testing.T) {
	st := testutil.NewStore(t)
	mustSongWithLyrics(t, st, "Winter",
		"winter morning\nriver bank\n\n[Chorus]\nBeyond the river!\n\n"+
			"winter river\nsilent forest\n\n"+"another winter")
	for _, tc := range []struct{ query, want string }{
		{"river", "Beyond the ⟦river⟧!"},
		// Winter is also the title. Its position in the lyrics still counts.
		{"river winter", "⟦winter⟧ ⟦river⟧\nsilent forest"},
		{"forest", "winter river\nsilent ⟦forest⟧"},
		{"silent winter river", "⟦winter⟧ ⟦river⟧\n⟦silent⟧ forest"},
	} {
		cards, total, err := st.ListSongCards(t.Context(), store.SongFilter{Query: tc.query})
		if err != nil || total != 1 || len(cards) != 1 || cards[0].Snippet == nil {
			t.Fatalf("%q: got %v total=%d err=%v", tc.query, cards, total, err)
		}
		if got := *cards[0].Snippet; got != tc.want {
			t.Errorf("%q: got %q, want %q", tc.query, got, tc.want)
		}
	}
}

func TestLyricPassageTitleInAnotherVerse(t *testing.T) {
	st := testutil.NewStore(t)
	mustSongWithLyrics(t, st, "A lantern", "winter by the river")
	mustSongWithLyrics(t, st, "Z lantern", "winter river\n\nlantern")
	f := store.SongFilter{Query: "lantern winter river", Limit: 1}
	cards, total, err := st.ListSongCards(t.Context(), f)
	if err != nil || total != 2 || len(cards) != 1 || cards[0].Title != "Z lantern" {
		t.Fatalf("closer words should win despite a repeated title: %+v total=%d err=%v", cards, total, err)
	}
}

func TestLyricDensityOverlappingPrefixes(t *testing.T) {
	st := testutil.NewStore(t)
	for _, tc := range []struct {
		body string
		want float64
	}{
		{"winner wind winter", 1},
		{"winter wind winner", 1},
		{"winter x wind", 0},
		{"winner x wind winter", 0.5},
		{"winner x x x wind winter winner", 1},
	} {
		var got float64
		err := st.Pool().QueryRow(t.Context(), `
			SELECT app_lyric_density(to_tsvector('simple', $1),
				ARRAY['winter:*', 'wind:*', 'win:*']::tsquery[])`, tc.body).Scan(&got)
		if err != nil || got != tc.want {
			t.Errorf("%q: density %v err=%v, want %v", tc.body, got, err, tc.want)
		}
	}
}

func TestLyricPhraseOrder(t *testing.T) {
	st := testutil.NewStore(t)
	mustSongWithLyrics(t, st, "A reverse", "[Chorus]\nΜου αγάπη")
	mustSongWithLyrics(t, st, "B apart", "αγάπη και μου")
	mustSongWithLyrics(t, st, "C forward", "Αγάπη, μου!")
	for _, tc := range []struct{ query, first string }{
		{"αγαπη μου", "C forward"},
		{"agapi mou", "C forward"},
		{"ΑΓΑΠΗ, ΜΟΥ", "C forward"},
		{"μου αγαπη", "A reverse"},
	} {
		f := store.SongFilter{Query: tc.query, Limit: 1}
		songs, total, err := st.ListSongs(t.Context(), f)
		if err != nil || total != 3 || len(songs) != 1 || songs[0].Title != tc.first {
			t.Errorf("%q: got %v total=%d err=%v, want %s first", tc.query, titles(songs), total, err, tc.first)
		}
		cards, total, err := st.ListSongCards(t.Context(), f)
		if err != nil || total != 3 || len(cards) != 1 || cards[0].Title != tc.first {
			t.Errorf("%q: got %+v total=%d err=%v", tc.query, cards, total, err)
		}
	}
}

func TestLyricPhraseRepetitions(t *testing.T) {
	st := testutil.NewStore(t)
	mustSongWithLyrics(t, st, "A once", "[Chorus]\nstay here")
	mustSongWithLyrics(t, st, "B apart", "stay here stay")
	mustSongWithLyrics(t, st, "C twice", "[Chorus]\nstay here\n\nstay stay here")
	for _, query := range []string{"stay stay", "stay stay here"} {
		f := store.SongFilter{Query: query}
		got, total, err := st.ListSongs(t.Context(), f)
		if err != nil || total != 3 || len(got) != 3 || got[0].Title != "C twice" {
			t.Fatalf("%q: got %v total=%d err=%v", query, titles(got), total, err)
		}
		f.Sort, f.Offset = store.SortTitle, 2
		cards, count, err := st.ListSongCards(t.Context(), f)
		if err != nil || count != total || len(cards) != 1 || cards[0].ID != got[0].ID ||
			cards[0].Snippet == nil || !strings.HasPrefix(*cards[0].Snippet, "⟦stay⟧ ⟦stay⟧") {
			t.Errorf("%q: got %+v total=%d err=%v", query, cards, count, err)
		}
	}
}

func TestLyricPhraseBoundaries(t *testing.T) {
	st := testutil.NewStore(t)
	mustSongWithLyrics(t, st, "A", "winter\n\nriver")
	mustSongWithLyrics(t, st, "B", "river\n\nwinter")
	mustSongWithLyrics(t, st, "C", "[Chorus]\nriver winter\n\nwinter\nriver")
	got, total, err := st.ListSongs(t.Context(), store.SongFilter{Query: "winter river"})
	if err != nil || total != 3 || len(got) != 3 || got[0].Title != "C" {
		t.Fatalf("got %v total=%d err=%v", titles(got), total, err)
	}
	if *got[1].Score != *got[2].Score {
		t.Error("verse break counted as an ordered phrase")
	}
	if got[0].Snippet == nil || *got[0].Snippet != "⟦winter⟧\n⟦river⟧" {
		t.Errorf("expected the ordered verse instead of the reversed chorus: %+v", got[0])
	}
}

func TestLyricPhraseTitleTypo(t *testing.T) {
	st := testutil.NewStore(t)
	mustSongWithLyrics(t, st, "Ναζιάρα μου", "άλλοι στίχοι")
	mustSongWithLyrics(t, st, "Αλλού", "ναζάρα μου")
	got, total, err := st.ListSongs(t.Context(), store.SongFilter{Query: "Ναζάρα μου"})
	if err != nil || total != 2 || len(got) != 2 || got[0].Title != "Ναζιάρα μου" {
		t.Fatalf("short phrase outranked a likely title typo: %v total=%d err=%v", titles(got), total, err)
	}
}

func TestLyricPhraseWithinLyricsOnly(t *testing.T) {
	st := testutil.NewStore(t)
	mustSongWithLyrics(t, st, "A winter", "river")
	mustSongWithLyrics(t, st, "B winter", "winter river")
	got, total, err := st.ListSongs(t.Context(), store.SongFilter{Query: "winter river"})
	if err != nil || total != 2 || len(got) != 2 || got[0].Title != "B winter" {
		t.Fatalf("got %v total=%d err=%v", titles(got), total, err)
	}
	if *got[0].Score-*got[1].Score < 1 {
		t.Error("only the phrase entirely in the lyrics should earn a point")
	}
}

func TestLyricPhraseRepeatedMiddleWord(t *testing.T) {
	st := testutil.NewStore(t)
	const phrase = "winter river river light"
	mustSongWithLyrics(t, st, "A", phrase)
	mustSongWithLyrics(t, st, "B", phrase+" then winter river light")
	got, total, err := st.ListSongs(t.Context(), store.SongFilter{Query: phrase})
	if err != nil || total != 2 || len(got) != 2 {
		t.Fatalf("got %v total=%d err=%v", titles(got), total, err)
	}
	if *got[0].Score != *got[1].Score {
		t.Errorf("a shorter partial raised the full phrase score: %v vs %v", *got[0].Score, *got[1].Score)
	}
}
