package api_test

import (
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"slices"
	"strconv"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/christos/lyrics/backend/internal/api"
	"github.com/christos/lyrics/backend/internal/auth"
	"github.com/christos/lyrics/backend/internal/config"
	"github.com/christos/lyrics/backend/internal/httpx"
	"github.com/christos/lyrics/backend/internal/store"
	"github.com/christos/lyrics/backend/internal/testutil"
)

// TestCatalogScale is opt-in. It uses the same disposable database as API
// integration tests. Run each size on its own with -count=1 -v.
func TestCatalogScale(t *testing.T) {
	measureCatalog(t, scaleStore(t))
}

func scaleStore(t *testing.T) *store.Store {
	t.Helper()
	raw := os.Getenv("SONGFOLIO_SCALE")
	if raw == "" {
		t.Skip("set SONGFOLIO_SCALE to seed and measure a synthetic catalog")
	}
	size, err := strconv.Atoi(raw)
	if err != nil || size < 1000 || size > 100000 {
		t.Fatal("SONGFOLIO_SCALE must be between 1000 and 100000")
	}
	st := seedCatalogSize(t, size)
	if rawMax := os.Getenv("SONGFOLIO_BENCH_POOL"); rawMax != "" {
		maxConns, err := strconv.ParseInt(rawMax, 10, 32)
		if err != nil || maxConns < 1 {
			t.Fatal("SONGFOLIO_BENCH_POOL must be positive")
		}
		st.Close()
		options := config.DefaultDatabasePool()
		options.MaxConns = int32(maxConns)
		st, err = store.NewWithPool(t.Context(), testutil.TestDatabaseURL(), options)
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(st.Close)
	}
	return st
}

func measureCatalog(t *testing.T, st *store.Store) {
	t.Helper()
	var artist, genre uuid.UUID
	if err := st.Pool().QueryRow(t.Context(), `SELECT p.id,g.id FROM people p CROSS JOIN genres g
 WHERE p.name='Μουσικός 3' AND g.slug='genre-12'`).Scan(&artist, &genre); err != nil {
		t.Fatal(err)
	}
	handler := api.NewServer(config.Config{}, st, nil, auth.NewAuthenticator(nil, st, nil)).Routes()
	old := slog.Default()
	slog.SetDefault(slog.New(slog.DiscardHandler))
	t.Cleanup(func() { slog.SetDefault(old) })
	paths := []struct{ name, path string }{
		{"cards", "/songs?view=card&sort=newest&limit=20&offset=20"},
		{"full", "/songs?limit=20&offset=20"},
		{"artist", "/songs?person=" + artist.String() + "&sort=newest&limit=20"},
		{"genre", "/songs?view=card&genre_slug=genre-12&limit=20"},
		{"search", "/songs?q=θαλασσα&view=card&limit=20"},
		{"alphabetical", "/songs?view=card&sort=title&limit=20"},
		{"home", "/songs?view=card&sort=newest&limit=20"},
	}
	read := func(i int) time.Duration {
		req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/api/v1"+paths[i].path, http.NoBody)
		w := httptest.NewRecorder()
		start := time.Now()
		handler.ServeHTTP(w, req)
		elapsed := time.Since(start)
		if w.Code != http.StatusOK {
			t.Errorf("%s returned %d: %s", paths[i].name, w.Code, w.Body.String())
		}
		return elapsed
	}
	for i, tc := range paths {
		for range 6 {
			read(i)
		}
		samples := make([]time.Duration, 30)
		for n := range samples {
			samples[n] = read(i)
		}
		reportLatencies(t, tc.name, samples)
	}

	// A fixed mixture avoids letting a fast endpoint dominate the load.
	const workers = 16
	mix := []int{0, 1, 2, 3, 4, 0, 1, 2, 3, 5}
	samples := make([]time.Duration, workers*len(mix)*2)
	var group sync.WaitGroup
	before := st.Pool().Stat()
	start := time.Now()
	for worker := range workers {
		group.Go(func() {
			for n := worker; n < len(samples); n += workers {
				samples[n] = read(mix[n%len(mix)])
			}
		})
	}
	group.Wait()
	elapsed := time.Since(start)
	after := st.Pool().Stat()
	reportLatencies(t, "mixed", samples)
	t.Logf("workers=%d max_conns=%d requests_per_second=%.1f total_pool_wait_ms=%.1f", workers, after.MaxConns(), float64(len(samples))/elapsed.Seconds(), float64(after.EmptyAcquireWaitTime()-before.EmptyAcquireWaitTime())/float64(time.Millisecond))

	// Time committed store writes and their readback, including denormalization,
	// foreign keys and indexing. Excludes parsing and import conflict checks.
	writes := make([]time.Duration, 100)
	for n := range writes {
		in := store.SongInput{
			Title: fmt.Sprintf("Δοκιμή %d", n), Lyrics: "Άνεμος και φως", Language: "el",
			Credits:    []store.Credit{{PersonID: artist, Role: store.CreditComposer}},
			GenreIDs:   []uuid.UUID{genre},
			Recordings: []store.RecordingInput{{Performers: []store.RecordingPerformer{{PersonID: artist}}}},
		}
		begin := time.Now()
		if _, err := st.CreateSong(t.Context(), in, uuid.Nil); err != nil {
			t.Fatal(err)
		}
		writes[n] = time.Since(begin)
	}
	reportLatencies(t, "insert", writes)
}

func reportLatencies(t *testing.T, name string, samples []time.Duration) {
	t.Helper()
	slices.Sort(samples)
	half := len(samples) / 2
	median := (samples[half-1] + samples[half]) / 2
	t.Logf("%s n=%d median_us=%.2f p95_us=%.2f", name, len(samples), float64(median)/1e3, float64(samples[(len(samples)*95-1)/100])/1e3)
}

// TestGreekSearchScale measures uncached requests separately from the mixed
// workload. The synthetic artist typo matches nearly every credit, so scope
// it to a single genre to measure a realistic number of ranked results.
func TestGreekSearchScale(t *testing.T) {
	st := scaleStore(t)
	// Give the selective group multiple verses and a repeated chorus so
	// ranking has to choose among real passages for every matching song.
	if _, err := st.Pool().Exec(t.Context(), `
		UPDATE songs SET lyrics = lyrics || E'\n\n' ||
		  repeat(E'Στους δρόμους του χειμώνα\nΔίπλα στη φωτιά\nΟ ήλιος θα φανεί\n\n' ||
		         E'Γύρνα πάλι κοντά μου\nΜε τα κύματα στον άνεμο\nΦέρε μου την αυγή\n\n', 3)
		WHERE search_vector @@ to_tsquery('public.app_simple', 'θαλασσα')`); err != nil {
		t.Fatal(err)
	}
	if _, err := st.Pool().Exec(t.Context(), "VACUUM (ANALYZE) songs, song_lyric_passages"); err != nil {
		t.Fatal(err)
	}
	measureGreekSearch(t, st)
}

func measureGreekSearch(t *testing.T, st *store.Store) {
	t.Helper()
	handler := api.NewServer(config.Config{}, st, nil, auth.NewAuthenticator(nil, st, nil)).Routes()
	old := slog.Default()
	slog.SetDefault(slog.New(slog.DiscardHandler))
	t.Cleanup(func() { slog.SetDefault(old) })
	for _, tc := range []struct{ name, query string }{
		{"broad", "q=θαλασσα"},
		{"greeklish-prefix", "q=th"},
		{"selective", "q=θαλασσα+10"},
		{"newest", "q=θαλασσα&sort=newest"},
		{"typo", "q=Μουσκός&genre_slug=genre-12"},
		{"memory", "q=μουσικος+θαλασσα+ξεχασμενη"},
		{"passage", "q=κυματα+ανεμο+ξεχασμενη"},
		{"ordered", "q=κυματα+στον+ανεμο"},
	} {
		path := "/api/v1/songs?view=card&limit=20&" + tc.query
		samples := make([]time.Duration, 30)
		var first []byte
		var total int
		for i := -6; i < len(samples); i++ {
			req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, path, http.NoBody)
			w := httptest.NewRecorder()
			start := time.Now()
			handler.ServeHTTP(w, req)
			elapsed := time.Since(start)
			if w.Code != http.StatusOK {
				t.Fatalf("%s: %d %s", tc.name, w.Code, w.Body.String())
			}
			if i == len(samples)-1 && !slices.Equal(first, w.Body.Bytes()) {
				t.Fatalf("%s: search results changed between warmup and final request", tc.name)
			}
			if i == -6 {
				first = w.Body.Bytes()
				var page struct {
					Meta struct {
						Total int `json:"total"`
					} `json:"meta"`
					Data []json.RawMessage `json:"data"`
				}
				if err := json.Unmarshal(w.Body.Bytes(), &page); err != nil {
					t.Fatal(err)
				}
				if page.Meta.Total < 1 || len(page.Data) != min(20, page.Meta.Total) {
					t.Fatalf("%s: unexpected result count %d (page size %d)", tc.name, page.Meta.Total, len(page.Data))
				}
				total = page.Meta.Total
			}
			if i >= 0 {
				samples[i] = elapsed
			}
		}
		reportLatencies(t, fmt.Sprintf("%s hits=%d", tc.name, total), samples)
	}
}

// TestSitemapScale times a whole song-address walk, including JSON decoding.
// Keep the requests serial to measure API work independently of browser or
// sitemap concurrency. A missing page must never look like a speedup.
func TestSitemapScale(t *testing.T) {
	st := scaleStore(t)
	handler := api.NewServer(config.Config{}, st, nil, auth.NewAuthenticator(nil, st, nil)).Routes()
	old := slog.Default()
	slog.SetDefault(slog.New(slog.DiscardHandler))
	t.Cleanup(func() { slog.SetDefault(old) })

	size, _ := strconv.Atoi(os.Getenv("SONGFOLIO_SCALE")) // validated by scaleStore
	for _, mode := range []string{"offset", "cursor"} {
		t.Run(mode, func(t *testing.T) { measureAddresses(t, handler, size, mode) })
	}
}

func measureAddresses(t *testing.T, handler http.Handler, size int, mode string) {
	t.Helper()
	limit := 100
	if mode == "cursor" {
		limit = 1000
	}
	samples := make([]time.Duration, 0, 10)
	for i := range 11 {
		seen := make(map[string]bool, size)
		requests, bytes := 0, 0
		cursor := "start"
		start := time.Now()
		for offset := 0; offset < size; offset += limit {
			path := fmt.Sprintf("/api/v1/song-addresses?limit=%d&offset=%d", limit, offset)
			if mode == "cursor" {
				path = "/api/v1/song-addresses?cursor=" + cursor
			}
			req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, path, http.NoBody)
			w := httptest.NewRecorder()
			handler.ServeHTTP(w, req)
			requests++
			bytes += w.Body.Len()
			if w.Code != http.StatusOK {
				t.Fatalf("%s: %d %s", path, w.Code, w.Body.String())
			}
			var page struct {
				httpx.ListResponse[store.SongAddress]
				Next string
			}
			if err := json.Unmarshal(w.Body.Bytes(), &page); err != nil {
				t.Fatal(err)
			}
			if mode == "cursor" {
				cursor = page.Next
				if (cursor != "") != (offset+limit < size) {
					t.Fatalf("%s: unexpected continuation %q", path, cursor)
				}
			}
			if (mode == "offset" && page.Meta.Total != size) || len(page.Data) != min(limit, size-offset) {
				t.Fatalf("%s: unexpected total %d or page size %d", path, page.Meta.Total, len(page.Data))
			}
			for _, row := range page.Data {
				if row.Slug == "" || seen[row.Slug] || row.UpdatedAt.IsZero() {
					t.Fatalf("%s: invalid or repeated address %q", path, row.Slug)
				}
				seen[row.Slug] = true
			}
		}
		if i > 0 {
			samples = append(samples, time.Since(start))
		} else {
			t.Logf("song addresses=%d requests=%d bytes=%d", len(seen), requests, bytes)
		}
	}
	reportLatencies(t, "sitemap songs", samples)
}
