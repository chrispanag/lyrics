package auth

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"slices"
	"strings"

	"github.com/google/uuid"

	"github.com/christos/lyrics/backend/internal/httpx"
	"github.com/christos/lyrics/backend/internal/store"
)

type contextKey string

const (
	principalKey contextKey = "principal"
	scopesKey    contextKey = "scopes"
)

type UserStore interface {
	GetUserByPreludeID(ctx context.Context, preludeID string) (*store.User, error)
	ProvisionUser(ctx context.Context, preludeID, email string, role store.Role) (*store.User, error)
}

type Authenticator struct {
	verifier *Verifier
	users    UserStore
	isAdmin  func(email string) bool
}

func NewAuthenticator(v *Verifier, users UserStore, isBootstrapAdmin func(string) bool) *Authenticator {
	if isBootstrapAdmin == nil {
		isBootstrapAdmin = func(string) bool { return false }
	}
	return &Authenticator{verifier: v, users: users, isAdmin: isBootstrapAdmin}
}

func FromContext(ctx context.Context) *store.User {
	user, _ := ctx.Value(principalKey).(*store.User)
	return user
}

func HasScope(ctx context.Context, scope string) bool {
	scopes, _ := ctx.Value(scopesKey).([]string)
	return slices.Contains(scopes, scope)
}

func MustFromContext(ctx context.Context) *store.User {
	user := FromContext(ctx)
	if user == nil {
		panic("auth: no principal in context; handler is not behind Authenticator.Required")
	}
	return user
}

func bearerToken(r *http.Request) string {
	header := r.Header.Get("Authorization")
	if header == "" {
		return ""
	}
	scheme, token, found := strings.Cut(header, " ")
	if !found || !strings.EqualFold(scheme, "Bearer") {
		return ""
	}
	return strings.TrimSpace(token)
}

func (a *Authenticator) resolve(ctx context.Context, raw string) (*store.User, *Claims, error) {
	claims, err := a.verifier.Verify(ctx, raw)
	if err != nil {
		if errors.Is(err, ErrInvalidToken) {
			return nil, nil, httpx.Unauthorized("Access token is invalid or has expired.").WithCause(err)
		}
		return nil, nil, httpx.Internal("Unable to verify credentials.").WithCause(err)
	}

	user, err := a.users.GetUserByPreludeID(ctx, claims.UserID)
	if err == nil {
		return user, claims, nil
	}
	if !store.IsNotFound(err) {
		return nil, nil, httpx.Internal("Unable to load your account.").WithCause(err)
	}

	if claims.Email == "" {
		return nil, nil, httpx.Internal("Account cannot be provisioned.").WithCause(
			errors.New("token has no email claim; configure an `email` custom claim " +
				"for this Prelude application (see README: Prelude setup)"))
	}

	role := store.RoleUser
	if a.isAdmin(claims.Email) {
		role = store.RoleAdmin
	}

	user, err = a.users.ProvisionUser(ctx, claims.UserID, claims.Email, role)
	if err != nil {
		if store.IsEmailTaken(err) {
			slog.Warn("local row holds this address under another prelude account",
				"prelude_user_id", claims.UserID, "email", claims.Email)
			return nil, nil, httpx.Conflict(
				"Your email address is registered to another account. Please contact support.").
				WithCause(err)
		}
		return nil, nil, httpx.Internal("Unable to provision your account.").WithCause(err)
	}

	slog.Info("provisioned user on first authenticated request",
		"user_id", user.ID, "role", user.Role)
	return user, claims, nil
}

func (a *Authenticator) Optional(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		raw := bearerToken(r)
		if raw == "" {
			next.ServeHTTP(w, r)
			return
		}

		user, claims, err := a.resolve(r.Context(), raw)
		if err != nil {
			httpx.WriteError(w, r, err)
			return
		}

		ctx := context.WithValue(r.Context(), principalKey, user)
		ctx = context.WithValue(ctx, scopesKey, claims.Scopes)
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}

func (a *Authenticator) Required(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if FromContext(r.Context()) == nil {
			httpx.WriteError(w, r, httpx.Unauthorized("Authentication is required for this action."))
			return
		}
		next.ServeHTTP(w, r)
	})
}

func RequireVerifiedEmail(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user := FromContext(r.Context())
		if user == nil {
			httpx.WriteError(w, r, httpx.Unauthorized("Authentication is required for this action."))
			return
		}
		if !user.EmailVerified() {
			httpx.WriteError(w, r, httpx.Forbidden(
				"Confirm your email address before using your account."))
			return
		}
		next.ServeHTTP(w, r)
	})
}

func RequireRole(minimum store.Role) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			user := FromContext(r.Context())
			if user == nil {
				httpx.WriteError(w, r, httpx.Unauthorized("Authentication is required for this action."))
				return
			}
			if !user.Role.AtLeast(minimum) {
				httpx.WriteError(w, r, httpx.Forbidden(
					"This action requires the %s role.", minimum))
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

func CanEditSong(user *store.User, createdBy *uuid.UUID) bool {
	if user == nil {
		return false
	}
	if user.Role == store.RoleAdmin {
		return true
	}
	if user.Role != store.RoleContributor {
		return false
	}
	return createdBy != nil && *createdBy == user.ID
}
