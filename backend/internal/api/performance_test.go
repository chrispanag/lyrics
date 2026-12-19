package api_test

import (
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/christos/lyrics/backend/internal/api"
	"github.com/christos/lyrics/backend/internal/auth"
	"github.com/christos/lyrics/backend/internal/config"
	"github.com/christos/lyrics/backend/internal/store"
	"github.com/christos/lyrics/backend/internal/testutil"
)

// Generate the same distribution for every run. Vary created_at so paging
// doesn't depend on random UUIDs. One in ten songs matches the Greek search.
func benchmarkCatalog(tb testing.TB) *store.Store {
	tb.Helper()
	return seedCatalogSize(tb, 1000)
}

func seedCatalogSize(tb testing.TB, size int) *store.Store {
	tb.Helper()
	st := testutil.NewStore(tb)
	start := time.Now()
	_, err := st.Pool().Exec(tb.Context(), `
 INSERT INTO people(name) SELECT 'Μουσικός ' || i FROM generate_series(1,400) i;
 INSERT INTO genres(name,slug,description)
 SELECT 'Είδος ' || i, 'genre-' || i,
        string_agg(format('Το είδος %s περιλαμβάνει τραγούδια και ηχογραφήσεις από το %s.', i, y), ' ' ORDER BY y)
 FROM generate_series(1,20) i CROSS JOIN generate_series(1950,1965) y GROUP BY i;
`)
	if err != nil {
		tb.Fatal(err)
	}
	// Each new slug holds a transaction-scoped lock. Bound the number
	// held at once even on a large catalog.
	for first := 1; first <= size; first += 1000 {
		if _, err := st.Pool().Exec(tb.Context(), ` INSERT INTO songs(title,lyrics,created_at)
 SELECT 'Τραγούδι ' || i, repeat('Άνεμος και φως ',12) || CASE WHEN i%10=0 THEN 'θάλασσα' ELSE 'πόλη' END,
 '2026-01-01'::timestamptz + i * interval '1 minute' FROM generate_series($1::int,$2::int) i;
`, first, min(first+999, size)); err != nil {
			tb.Fatal(err)
		}
	}
	_, err = st.Pool().Exec(tb.Context(), ` INSERT INTO song_genres SELECT s.id,g.id FROM songs s
 JOIN genres g ON g.slug='genre-' || (split_part(s.title,' ',2)::int%20+1);
 INSERT INTO song_credits(song_id,person_id,role)
 SELECT s.id,p.id,'composer' FROM songs s JOIN people p ON p.name='Μουσικός ' || (split_part(s.title,' ',2)::int%400+1);
 INSERT INTO recordings(song_id,release_year) SELECT id,1964 FROM songs;
 INSERT INTO recording_credits(recording_id,person_id)
 SELECT r.id,p.id FROM recordings r JOIN songs s ON s.id=r.song_id JOIN people p ON p.name='Μουσικός ' || ((split_part(s.title,' ',2)::int+1)%400+1);
`)
	if err != nil {
		tb.Fatal(err)
	}
	tb.Logf("loaded %d songs and relations in %v", size, time.Since(start))
	// Flush pending GIN entries and refresh planner statistics before reads.
	if _, err := st.Pool().Exec(tb.Context(), "VACUUM (ANALYZE) songs, song_credits, recordings, recording_credits, people, song_genres, genres"); err != nil {
		tb.Fatal(err)
	}
	return st
}

func BenchmarkCatalog(b *testing.B) {
	st := benchmarkCatalog(b)
	// Artist pages consume full summaries to show the person's credit roles.
	var artist string
	if err := st.Pool().QueryRow(b.Context(), "SELECT id::text FROM people WHERE name = 'Μουσικός 3'").Scan(&artist); err != nil {
		b.Fatal(err)
	}
	handler := api.NewServer(config.Config{}, st, nil, auth.NewAuthenticator(nil, st, nil)).Routes()
	old := slog.Default()
	slog.SetDefault(slog.New(slog.DiscardHandler))
	b.Cleanup(func() { slog.SetDefault(old) })
	for _, tc := range []struct{ name, path string }{
		{"Home", "/songs?sort=newest&limit=20&offset=0&view=card"},
		{"Page", "/songs?sort=newest&limit=20&offset=20&view=card"},
		{"Search", "/songs?q=θαλασσα&limit=20&view=card"},
		{"FullPage", "/songs?offset=20&limit=20"},
		{"FullArtist", "/songs?person=" + artist + "&sort=newest&limit=20&offset=0"},
		{"Song", "/songs/tragoydi-1"},
		{"Genres", "/genres"},
		{"People", "/people?limit=100&offset=0"},
	} {
		b.Run(tc.name, func(b *testing.B) {
			req := httptest.NewRequestWithContext(b.Context(), http.MethodGet, "/api/v1"+tc.path, http.NoBody)
			var size int
			b.ReportAllocs()
			for b.Loop() {
				w := httptest.NewRecorder()
				handler.ServeHTTP(w, req)
				if w.Code != http.StatusOK {
					b.Fatalf("%d: %s", w.Code, w.Body.String())
				}
				size = w.Body.Len()
			}
			b.ReportMetric(float64(size), "bytes/response")
		})
	}
}
