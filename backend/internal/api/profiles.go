package api

import (
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/christos/lyrics/backend/internal/auth"
	"github.com/christos/lyrics/backend/internal/httpx"
	"github.com/christos/lyrics/backend/internal/imaging"
	"github.com/christos/lyrics/backend/internal/store"
)

func validPartialDate(value string) bool {
	if value == "" {
		return true
	}
	for _, layout := range []string{"2006", "2006-01", "2006-01-02"} {
		if date, err := time.Parse(layout, value); err == nil && date.Year() > 0 {
			return true
		}
	}
	return false
}

func (s *Server) handleArtistProfile(w http.ResponseWriter, r *http.Request) error {
	id, err := urlUUID(r)
	if err != nil {
		return err
	}
	var req *struct {
		store.ArtistProfile
		Photo []byte `json:"photo"`
	}
	if err := httpx.DecodeJSON(w, r, &req); err != nil {
		return err
	}
	if req == nil {
		return httpx.BadRequest("Supply an artist profile object.")
	}
	req.Bio = strings.TrimSpace(req.Bio)
	if utf8.RuneCountInString(req.Bio) > 10000 {
		return httpx.Validation("Use at most 10,000 characters for the bio.")
	}
	if !validPartialDate(req.BirthDate) || !validPartialDate(req.DeathDate) {
		return httpx.Validation("Enter a valid date as YYYY, YYYY-MM or YYYY-MM-DD.")
	}
	// Compare only the precision known for both dates.
	n := min(len(req.BirthDate), len(req.DeathDate))
	if req.BirthDate[:n] > req.DeathDate[:n] {
		return httpx.Validation("Death cannot be before birth.")
	}
	names := req.Nicknames[:0]
	seen := map[string]bool{}
	for _, name := range req.Nicknames {
		name = strings.TrimSpace(name)
		key := strings.ToLower(name)
		if name == "" || seen[key] {
			continue
		}
		if nameProblem(name) != "" || strings.ContainsAny(name, "\r\n") {
			return httpx.Validation("Use one short nickname per line.")
		}
		seen[key] = true
		names = append(names, name)
	}
	req.Nicknames = names
	if len(req.Photo) > 0 {
		if !s.avatarLimiter.allow(auth.MustFromContext(r.Context()).ID.String()) {
			return httpx.RateLimited("Too many picture uploads. Please try again shortly.")
		}
		req.Photo, _, err = imaging.Normalize(req.Photo)
		if err != nil {
			return avatarError(err)
		}
	}
	person, err := s.store.UpdateArtistProfile(r.Context(), id, req.ArtistProfile, req.Photo)
	if err != nil {
		return storeError(err, "Artist")
	}
	s.catalog.invalidate()
	httpx.JSON(w, http.StatusOK, person)
	return nil
}

func (s *Server) handleArtistPhoto(w http.ResponseWriter, r *http.Request) error {
	id, err := urlUUID(r)
	if err != nil {
		return err
	}
	photo, err := s.store.ArtistPhoto(r.Context(), id)
	if err != nil {
		return storeError(err, "Picture")
	}
	return servePicture(w, r, photo)
}

func (s *Server) handleGetGenreDescription(w http.ResponseWriter, r *http.Request) error {
	id, err := urlUUID(r)
	if err != nil {
		return err
	}
	description, err := s.store.GenreDescription(r.Context(), id)
	if err != nil {
		return storeError(err, "Genre")
	}
	httpx.JSON(w, http.StatusOK, map[string]string{"description": description})
	return nil
}

func (s *Server) handleGenreDescription(w http.ResponseWriter, r *http.Request) error {
	id, err := urlUUID(r)
	if err != nil {
		return err
	}
	var req struct {
		Description *string `json:"description"`
	}
	if err := httpx.DecodeJSON(w, r, &req); err != nil {
		return err
	}
	if req.Description == nil || utf8.RuneCountInString(*req.Description) > 10000 {
		return httpx.Validation("Supply a description of up to 10,000 characters.")
	}
	if err := s.store.SetGenreDescription(r.Context(), id, strings.TrimSpace(*req.Description)); err != nil {
		return storeError(err, "Genre")
	}
	s.catalog.invalidate()
	w.WriteHeader(http.StatusNoContent)
	return nil
}
