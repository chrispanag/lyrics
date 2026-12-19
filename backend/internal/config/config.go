// Package config loads and validates process configuration from the
// environment, once and eagerly: a bad required value fails startup.
package config

import (
	"fmt"
	"log/slog"
	"os"
	"slices"
	"strconv"
	"strings"
	"time"
)

// Config holds every tunable the API needs. Field values are immutable after Load.
type Config struct {
	Port           int
	DatabaseURL    string
	DatabasePool   DatabasePool
	PreludeAppID   string
	PreludeAPIKey  string
	PreludeAPIBase string
	// PreludeSessionDomain is the custom host serving Prelude session endpoints
	// (e.g. `auth.songfolio.live`). The JWKS URL and expected issuer both derive
	// from it because Prelude's issuer is per-host; see CLAUDE.md, "Prelude tokens".
	PreludeSessionDomain string
	// PreludeJWKSURL and PreludeIssuer override the derived values; tests and
	// offline development point them at a locally served key set.
	PreludeJWKSURL string
	PreludeIssuer  string
	AdminEmails    []string
	CORSOrigins    []string
	// ClientIPHeader names the header carrying the caller's address for
	// per-address rate limits; empty uses the peer address. Only name a header
	// the proxy overwrites, or a forged value buys a fresh bucket per request.
	// On App Platform it is `DO-Connecting-IP`, not `X-Forwarded-For`.
	ClientIPHeader  string
	LogLevel        slog.Level
	ShutdownTimeout time.Duration
}

// sessionHost is the host the browser authenticates against: the configured
// custom domain, or the per-application default derived from the app ID.
func (c Config) sessionHost() string {
	if c.PreludeSessionDomain != "" {
		return c.PreludeSessionDomain
	}
	return c.PreludeAppID + ".session.prelude.dev"
}

// JWKSURL is the endpoint serving the public keys that sign Prelude access tokens.
func (c Config) JWKSURL() string {
	if c.PreludeJWKSURL != "" {
		return c.PreludeJWKSURL
	}
	return fmt.Sprintf("https://%s/.well-known/jwks.json", c.sessionHost())
}

// Issuer is the expected `iss` claim on every Prelude access token.
func (c Config) Issuer() string {
	if c.PreludeIssuer != "" {
		return c.PreludeIssuer
	}
	return "https://" + c.sessionHost()
}

// IsBootstrapAdmin reports whether an email is listed in ADMIN_EMAILS,
// case-insensitively.
func (c Config) IsBootstrapAdmin(email string) bool {
	needle := strings.ToLower(strings.TrimSpace(email))
	if needle == "" {
		return false
	}
	return slices.Contains(c.AdminEmails, needle)
}

// Load reads configuration from the environment, returning an error that names
// every problem at once rather than failing on the first one.
func Load() (Config, error) {
	var problems []string

	cfg := Config{
		Port:                 envInt("PORT", 8080, &problems),
		DatabaseURL:          os.Getenv("DATABASE_URL"),
		DatabasePool:         databasePool(&problems),
		PreludeAppID:         os.Getenv("PRELUDE_APP_ID"),
		PreludeAPIKey:        os.Getenv("PRELUDE_API_KEY"),
		PreludeAPIBase:       envString("PRELUDE_API_BASE", "https://api.prelude.dev"),
		PreludeSessionDomain: strings.TrimSpace(os.Getenv("PRELUDE_SESSION_DOMAIN")),
		PreludeJWKSURL:       strings.TrimSpace(os.Getenv("PRELUDE_JWKS_URL")),
		PreludeIssuer:        strings.TrimSpace(os.Getenv("PRELUDE_ISSUER")),
		AdminEmails:          envCSVLower("ADMIN_EMAILS"),
		CORSOrigins:          envCSV("CORS_ORIGINS"),
		ClientIPHeader:       strings.TrimSpace(os.Getenv("CLIENT_IP_HEADER")),
		LogLevel:             envLevel("LOG_LEVEL", slog.LevelInfo, &problems),
		ShutdownTimeout:      15 * time.Second,
	}

	if cfg.DatabaseURL == "" {
		problems = append(problems, "DATABASE_URL is required")
	}
	if cfg.PreludeAppID == "" {
		problems = append(problems, "PRELUDE_APP_ID is required (used for the JWKS URL and token issuer)")
	}
	if cfg.PreludeAPIKey == "" {
		problems = append(problems, "PRELUDE_API_KEY is required (used to create users via the Management API)")
	}
	// A bare host: both derived values add their own scheme and path.
	if strings.ContainsAny(cfg.PreludeSessionDomain, ":/") {
		problems = append(problems, fmt.Sprintf(
			"PRELUDE_SESSION_DOMAIN must be a bare host such as auth.songfolio.live, got %q",
			cfg.PreludeSessionDomain))
	}
	if len(cfg.CORSOrigins) == 0 {
		cfg.CORSOrigins = []string{"http://localhost:5173"}
	}

	if len(problems) > 0 {
		return Config{}, fmt.Errorf("invalid configuration:\n  - %s", strings.Join(problems, "\n  - "))
	}
	return cfg, nil
}

func envString(key, fallback string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return fallback
}

func envInt(key string, fallback int, problems *[]string) int {
	raw := strings.TrimSpace(os.Getenv(key))
	if raw == "" {
		return fallback
	}
	v, err := strconv.Atoi(raw)
	if err != nil {
		*problems = append(*problems, fmt.Sprintf("%s must be an integer, got %q", key, raw))
		return fallback
	}
	return v
}

func envCSV(key string) []string {
	raw := strings.TrimSpace(os.Getenv(key))
	if raw == "" {
		return nil
	}
	parts := strings.Split(raw, ",")
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		if trimmed := strings.TrimSpace(p); trimmed != "" {
			out = append(out, trimmed)
		}
	}
	return out
}

func envCSVLower(key string) []string {
	values := envCSV(key)
	for i, v := range values {
		values[i] = strings.ToLower(v)
	}
	return values
}

func envLevel(key string, fallback slog.Level, problems *[]string) slog.Level {
	raw := strings.TrimSpace(os.Getenv(key))
	if raw == "" {
		return fallback
	}
	var level slog.Level
	if err := level.UnmarshalText([]byte(raw)); err != nil {
		*problems = append(*problems, fmt.Sprintf("%s must be one of debug|info|warn|error, got %q", key, raw))
		return fallback
	}
	return level
}

// DatabasePool limits apply per API process.
type DatabasePool struct {
	MaxConns  int32
	MinConns  int32
	SlowQuery time.Duration
}

const defaultSlowQueryMS = 200

// DefaultDatabasePool supplies connection settings for CLI tools and tests.
func DefaultDatabasePool() DatabasePool {
	return DatabasePool{MaxConns: 10, MinConns: 1, SlowQuery: defaultSlowQueryMS * time.Millisecond}
}

func databasePool(problems *[]string) DatabasePool {
	read := func(key string, fallback int32) int32 {
		raw := strings.TrimSpace(os.Getenv(key))
		if raw == "" {
			return fallback
		}
		value, err := strconv.ParseInt(raw, 10, 32)
		if err != nil || value < 0 {
			*problems = append(*problems, key+" must be a non-negative 32-bit integer")
			return fallback
		}
		return int32(value)
	}
	pool := DefaultDatabasePool()
	pool.MaxConns = read("DB_POOL_MAX_CONNS", pool.MaxConns)
	pool.MinConns = read("DB_POOL_MIN_CONNS", pool.MinConns)
	pool.SlowQuery = time.Duration(read("DB_SLOW_QUERY_MS", defaultSlowQueryMS)) * time.Millisecond
	if pool.MaxConns == 0 || pool.MinConns > pool.MaxConns {
		*problems = append(*problems, "DB_POOL_MAX_CONNS must be positive and at least DB_POOL_MIN_CONNS")
	}
	return pool
}
