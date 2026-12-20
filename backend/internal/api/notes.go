package api

import (
	"net/http"
	"strings"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"

	"github.com/christos/lyrics/backend/internal/auth"
	"github.com/christos/lyrics/backend/internal/httpx"
	"github.com/christos/lyrics/backend/internal/store"
)

// The path owner is a precondition, never authority. A tab replaying a queue
// after another tab switches accounts must neither read nor write that account.
func (s *Server) handlePersonalNotes(w http.ResponseWriter, r *http.Request) error {
	owner := auth.MustFromContext(r.Context()).ID
	w.Header().Set("Cache-Control", "private, no-store")
	if chi.URLParam(r, "owner") != owner.String() {
		return httpx.Forbidden("These notes belong to another account.")
	}
	if r.Method == http.MethodGet {
		notes, err := s.store.PersonalNotes(r.Context(), owner)
		if err != nil {
			return storeError(err, "Notes")
		}
		if notes == nil {
			notes = []store.PersonalNote{}
		}
		httpx.JSON(w, http.StatusOK, notes)
		return nil
	}

	song, err := s.songID(r, "id")
	if err != nil {
		return err
	}
	if r.Method == http.MethodDelete {
		err = s.store.DeletePersonalNote(r.Context(), owner, song)
	} else {
		var req struct {
			Body string `json:"body"`
		}
		if err := httpx.DecodeJSON(w, r, &req); err != nil {
			return err
		}
		body := strings.TrimSpace(req.Body)
		if body == "" || strings.ContainsRune(body, 0) || utf8.RuneCountInString(body) > 12000 {
			return httpx.Validation("Enter a note of up to 12,000 characters.")
		}
		err = s.store.SavePersonalNote(r.Context(), owner, song, body)
	}
	if err != nil {
		return storeError(err, "Song")
	}
	httpx.NoContent(w)
	return nil
}
