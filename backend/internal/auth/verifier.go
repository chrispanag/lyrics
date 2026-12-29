package auth

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/lestrrat-go/httprc/v3"
	"github.com/lestrrat-go/jwx/v3/jwk"
	"github.com/lestrrat-go/jwx/v3/jwt"
)

var ErrInvalidToken = errors.New("invalid access token")

type Claims struct {
	UserID string
	Email  string
	Scopes []string
}

func (c *Claims) HasScope(scope string) bool {
	return slices.Contains(c.Scopes, scope)
}

var emailClaimNames = []string{"email", "email_address", "primary_email"}

type Verifier struct {
	jwksURL string
	issuer  string
	cache   *jwk.Cache
}

func NewVerifier(ctx context.Context, jwksURL, issuer string) (*Verifier, error) {
	cache, err := jwk.NewCache(ctx, httprc.NewClient())
	if err != nil {
		return nil, fmt.Errorf("create jwks cache: %w", err)
	}

	if err := cache.Register(ctx, jwksURL,
		jwk.WithMinInterval(15*time.Minute),
		jwk.WithMaxInterval(24*time.Hour),
	); err != nil {
		return nil, fmt.Errorf("register jwks url: %w", err)
	}

	fetchCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	if _, err := cache.Refresh(fetchCtx, jwksURL); err != nil {
		return nil, fmt.Errorf("fetch jwks from %s: %w", jwksURL, err)
	}

	return &Verifier{jwksURL: jwksURL, issuer: issuer, cache: cache}, nil
}

func (v *Verifier) issuerAccepted(issuer string) bool {
	return issuerHost(issuer) != "" && issuerHost(issuer) == issuerHost(v.issuer)
}

func issuerHost(issuer string) string {
	host := strings.TrimPrefix(strings.TrimPrefix(issuer, "https://"), "http://")
	return strings.TrimSuffix(host, "/")
}

func (v *Verifier) Verify(ctx context.Context, raw string) (*Claims, error) {
	set, err := v.cache.Lookup(ctx, v.jwksURL)
	if err != nil {
		return nil, fmt.Errorf("look up jwks: %w", err)
	}

	token, err := jwt.Parse([]byte(raw),
		jwt.WithKeySet(set),
		jwt.WithValidate(true),
		jwt.WithAcceptableSkew(15*time.Second),
	)
	if err != nil {
		return nil, fmt.Errorf("%w: %w", ErrInvalidToken, err)
	}

	issuer, ok := token.Issuer()
	if !ok || !v.issuerAccepted(issuer) {
		return nil, fmt.Errorf("%w: issuer %q is not %q", ErrInvalidToken, issuer, v.issuer)
	}

	claims := &Claims{}

	if sub, ok := token.Subject(); ok && sub != "" {
		claims.UserID = sub
	} else {
		var userID string
		if err := token.Get("user_id", &userID); err != nil || userID == "" {
			return nil, fmt.Errorf("%w: token identifies no user", ErrInvalidToken)
		}
		claims.UserID = userID
	}

	for _, name := range emailClaimNames {
		var email string
		if err := token.Get(name, &email); err == nil && email != "" {
			claims.Email = email
			break
		}
	}

	claims.Scopes = scopesFrom(token)

	return claims, nil
}

func scopesFrom(token jwt.Token) []string {
	var single string
	if err := token.Get("scope", &single); err == nil {
		return strings.Fields(single)
	}

	var many []string
	if err := token.Get("scope", &many); err == nil {
		return many
	}
	return nil
}
