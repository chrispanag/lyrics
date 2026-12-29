package api

import (
	"net/http"
	"strings"

	"github.com/google/uuid"

	"github.com/christos/lyrics/backend/internal/auth"
	"github.com/christos/lyrics/backend/internal/httpx"
	"github.com/christos/lyrics/backend/internal/store"
)

const clickRateLimit = 60

type clickRequest struct {
	VisitorID string `json:"visitor_id"`
}

func (s *Server) handleRecordSongClick(w http.ResponseWriter, r *http.Request) error {
	user := auth.FromContext(r.Context())

	key := clientIP(r, s.cfg.ClientIPHeader)
	if user != nil {
		key = user.ID.String()
	}
	if !s.clickLimiter.allow(key) {
		return httpx.RateLimited("Too many song opens. Please try again shortly.")
	}

	songID, err := s.songID(r, "id")
	if err != nil {
		return err
	}

	var req clickRequest
	if err := httpx.DecodeJSON(w, r, &req); err != nil {
		return err
	}

	actor, authenticated, err := clickActor(user, req.VisitorID)
	if err != nil {
		return err
	}

	if _, err := s.store.RecordSongClick(r.Context(), songID, actor, authenticated); err != nil {
		return storeError(err, "Song")
	}
	popularity, err := s.store.SongPopularity(r.Context(), songID)
	if err != nil {
		return storeError(err, "Song")
	}
	httpx.JSON(w, http.StatusOK, popularity)
	return nil
}

func clickActor(user *store.User, visitorID string) (string, bool, error) {
	if user != nil {
		return store.UserClickActor(user.ID), true, nil
	}

	visitor, err := uuid.Parse(strings.TrimSpace(visitorID))
	if err != nil || visitor == uuid.Nil {
		return "", false, httpx.BadRequest("Visitor id must be a UUID.")
	}
	return store.AnonymousClickActor(visitor), false, nil
}
