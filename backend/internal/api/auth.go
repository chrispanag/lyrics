package api

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/christos/lyrics/backend/internal/auth"
	"github.com/christos/lyrics/backend/internal/httpx"
	"github.com/christos/lyrics/backend/internal/prelude"
	"github.com/christos/lyrics/backend/internal/store"
)

type registerRequest struct {
	Email       string  `json:"email"`
	Password    string  `json:"password"`
	DisplayName *string `json:"display_name"`
}

func (s *Server) handleRegister(w http.ResponseWriter, r *http.Request) error {
	if !s.registerLimiter.allow(clientIP(r, s.cfg.ClientIPHeader)) {
		return httpx.RateLimited("Too many registration attempts. Please try again shortly.")
	}

	var req registerRequest
	if err := httpx.DecodeJSON(w, r, &req); err != nil {
		return err
	}

	email := normalizeEmail(req.Email)
	problems := validationErrors{}
	if !validEmail(email) {
		problems.add("email", "Enter a valid email address.")
	}
	if msg := validatePassword(req.Password); msg != "" {
		problems.add("password", msg)
	}
	displayName := trimmedPtr(req.DisplayName)
	if displayName != nil && utf8.RuneCountInString(*displayName) > maxNameLen {
		problems.add("display_name", "Display name is too long.")
	}
	if !problems.empty() {
		return httpx.Validation("Your account could not be created.").WithDetails(problems)
	}

	profile := profileFromDisplayName(displayName)

	preludeUserID, err := s.prelude.CreateUser(r.Context(), email, profile)
	if err != nil {
		switch {
		case errors.Is(err, prelude.ErrDuplicateIdentifier):
			return httpx.Conflict("An account with that email already exists.").WithCause(err)
		case errors.Is(err, prelude.ErrWeakPassword):
			return httpx.Validation("Your account could not be created.").
				WithDetails(validationErrors{"password": passwordRejectionMessage(err)}).WithCause(err)
		default:
			return authUnavailable(err)
		}
	}

	if err := s.prelude.SetPassword(r.Context(), preludeUserID, req.Password); err != nil {
		s.compensateFailedRegistration(r.Context(), preludeUserID, email)

		if errors.Is(err, prelude.ErrWeakPassword) {
			return httpx.Validation("Your account could not be created.").
				WithDetails(validationErrors{"password": passwordRejectionMessage(err)}).WithCause(err)
		}
		return authUnavailable(err)
	}

	role := store.RoleUser
	if s.cfg.IsBootstrapAdmin(email) {
		role = store.RoleAdmin
	}

	user, err := s.store.CreateUserRecord(r.Context(), preludeUserID, email, displayName, role)
	if err != nil {
		if store.IsEmailTaken(err) {
			s.compensateFailedRegistration(r.Context(), preludeUserID, email)
			slog.Error("local row holds this address under another prelude account",
				"prelude_user_id", preludeUserID, "error", err)
			return httpx.Conflict("An account with that email already exists.").WithCause(err)
		}

		slog.Error("created prelude user but failed to create local record",
			"prelude_user_id", preludeUserID, "error", err)
		return storeError(err, "Account")
	}

	httpx.JSON(w, http.StatusCreated, user)
	return nil
}

func (s *Server) compensateFailedRegistration(reqCtx context.Context, preludeUserID, email string) {
	ctx, cancel := context.WithTimeout(context.WithoutCancel(reqCtx), 10*time.Second)
	defer cancel()

	if err := s.prelude.DeleteUser(ctx, preludeUserID); err != nil {
		slog.ErrorContext(ctx, "failed to roll back partially created prelude user; "+
			"this email cannot be registered again until the account is deleted manually",
			"prelude_user_id", preludeUserID, "email", email, "error", err)
		return
	}
	slog.InfoContext(ctx, "rolled back partially created prelude user", "prelude_user_id", preludeUserID)
}

const EmailVerifyScope = "email:verify"

func (s *Server) handleVerifyEmail(w http.ResponseWriter, r *http.Request) error {
	user := auth.MustFromContext(r.Context())

	if user.EmailVerified() {
		httpx.JSON(w, http.StatusOK, user)
		return nil
	}

	if !auth.HasScope(r.Context(), EmailVerifyScope) {
		return httpx.Forbidden("Confirm your email address before using your account.")
	}

	updated, err := s.store.MarkEmailVerified(r.Context(), user.ID)
	if err != nil {
		return storeError(err, "Account")
	}

	httpx.JSON(w, http.StatusOK, updated)
	return nil
}

func authUnavailable(err error) *httpx.APIError {
	return httpx.Upstream("The authentication service is unavailable.").WithCause(err)
}

func passwordRejectionMessage(err error) string {
	var pe *prelude.Error
	if errors.As(err, &pe) && pe.Detail != "" {
		return pe.Detail
	}
	return "Password does not meet the requirements."
}

func profileFromDisplayName(displayName *string) *prelude.Profile {
	if displayName == nil {
		return nil
	}
	first, last, found := strings.Cut(strings.TrimSpace(*displayName), " ")
	if !found {
		return &prelude.Profile{FirstName: first}
	}
	return &prelude.Profile{FirstName: first, LastName: strings.TrimSpace(last)}
}
