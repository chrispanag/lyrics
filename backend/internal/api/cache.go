package api

import (
	"encoding/json"
	"net/http"
	"sync"
	"time"

	"github.com/christos/lyrics/backend/internal/httpx"
)

// Only server-selected keys may enter this per-process cache. It sits inside
// optional authentication. No headers, user data or arbitrary searches enter it.
type catalogCache struct {
	mu         sync.Mutex
	generation uint64
	entries    map[string]catalogEntry
}

type catalogEntry struct {
	body    []byte
	expires time.Time
}

func (c *catalogCache) invalidate() {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.generation++
	clear(c.entries)
}

// A write during a slow read must not let that read repopulate the cache.
func (c *catalogCache) serve(w http.ResponseWriter, key string, load func() (any, error)) error {
	if key == "" {
		result, err := load()
		if err != nil {
			return err
		}
		httpx.JSON(w, http.StatusOK, result)
		return nil
	}
	c.mu.Lock()
	entry, ok := c.entries[key]
	generation := c.generation
	c.mu.Unlock()
	status := "hit"
	if !ok || !time.Now().Before(entry.expires) {
		status = "miss"
		result, err := load()
		if err != nil {
			return err
		}
		body, err := json.Marshal(result)
		if err != nil {
			return httpx.Internal("Could not encode catalog.").WithCause(err)
		}
		entry = catalogEntry{body: append(body, '\n'), expires: time.Now().Add(30 * time.Second)}
		c.mu.Lock()
		if generation == c.generation {
			if c.entries == nil {
				c.entries = make(map[string]catalogEntry)
			}
			c.entries[key] = entry
		}
		c.mu.Unlock()
	}
	w.Header().Set("X-Catalog-Cache", status)
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	_, _ = w.Write(entry.body)
	return nil
}
