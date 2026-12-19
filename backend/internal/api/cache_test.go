package api

import (
	"errors"
	"net/http/httptest"
	"testing"
	"time"
)

func TestCatalogCache(t *testing.T) {
	var cache catalogCache
	fresh := func() (any, error) { return "fresh", nil }
	read := func(want string, load func() (any, error)) {
		t.Helper()
		w := httptest.NewRecorder()
		if err := cache.serve(w, "home", load); err != nil {
			t.Fatal(err)
		}
		if got := w.Header().Get("X-Catalog-Cache"); got != want {
			t.Fatalf("cache = %q, want %q", got, want)
		}
	}
	read("miss", func() (any, error) {
		cache.invalidate()
		return "before edit", nil
	})
	read("miss", fresh)
	read("hit", nil)
	cache.entries["home"] = catalogEntry{expires: time.Now().Add(-time.Minute)}
	failure := errors.New("offline")
	if err := cache.serve(httptest.NewRecorder(), "home", func() (any, error) { return nil, failure }); !errors.Is(err, failure) {
		t.Fatalf("load error = %v", err)
	}
	read("miss", fresh)
}
