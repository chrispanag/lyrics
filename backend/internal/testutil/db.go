package testutil

import (
	"context"
	"database/sql"
	"errors"
	"net/url"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/golang-migrate/migrate/v4"
	"github.com/golang-migrate/migrate/v4/database/postgres"
	_ "github.com/golang-migrate/migrate/v4/source/file"
	_ "github.com/jackc/pgx/v5/stdlib"

	"github.com/christos/lyrics/backend/internal/store"
)

const defaultTestDatabaseURL = "postgres://lyrics:lyrics@localhost:5433/lyrics?sslmode=disable"

var prepareDatabase = sync.OnceValue(func() error {
	if err := ensureDatabase(); err != nil {
		return err
	}
	return runMigrations(TestDatabaseURL())
})

func baseDatabaseURL() string {
	if raw := os.Getenv("TEST_DATABASE_URL"); raw != "" {
		return raw
	}
	return defaultTestDatabaseURL
}

func TestDatabaseURL() string {
	base := baseDatabaseURL()

	u, err := url.Parse(base)
	if err != nil {
		return base
	}
	u.Path = "/" + testDatabaseName()
	return u.String()
}

func testDatabaseName() string {
	name := strings.TrimSuffix(filepath.Base(os.Args[0]), ".test")

	sanitized := make([]rune, 0, len(name))
	for _, r := range strings.ToLower(name) {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') || r == '_' {
			sanitized = append(sanitized, r)
		}
	}
	if len(sanitized) == 0 {
		return "lyrics_test"
	}
	return "lyrics_test_" + string(sanitized)
}

func ensureDatabase() error {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	admin, err := sql.Open("pgx", baseDatabaseURL())
	if err != nil {
		return err
	}
	defer func() { _ = admin.Close() }()

	name := testDatabaseName()

	var exists bool
	err = admin.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM pg_database WHERE datname = $1)`, name).Scan(&exists)
	if err != nil {
		return err
	}
	if exists {
		return nil
	}

	if _, err := admin.ExecContext(ctx, `CREATE DATABASE `+name); err != nil {
		if strings.Contains(err.Error(), "already exists") {
			return nil
		}
		return err
	}
	return nil
}

func NewStore(tb testing.TB) *store.Store {
	tb.Helper()

	if err := requireDatabase(); err != nil {
		const hint = "PostgreSQL unavailable. Start it with make up or set TEST_DATABASE_URL"
		if os.Getenv("REQUIRE_TEST_DATABASE") == "1" {
			tb.Fatal(hint)
		}
		tb.Skip(hint)
	}

	if err := prepareDatabase(); err != nil {
		tb.Fatalf("prepare test database: %v", err)
	}

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	st, err := store.New(ctx, TestDatabaseURL())
	if err != nil {
		tb.Fatalf("connect to test database: %v", err)
	}
	tb.Cleanup(st.Close)

	truncate(tb, st)
	return st
}

func requireDatabase() error {
	db, err := sql.Open("pgx", baseDatabaseURL())
	if err != nil {
		return err
	}
	defer func() { _ = db.Close() }()

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	return db.PingContext(ctx)
}

func runMigrations(databaseURL string) (err error) {
	db, err := sql.Open("pgx", databaseURL)
	if err != nil {
		return err
	}
	defer func() { _ = db.Close() }()

	driver, err := postgres.WithInstance(db, &postgres.Config{})
	if err != nil {
		return err
	}

	m, err := migrate.NewWithDatabaseInstance("file://"+migrationsDir(), "postgres", driver)
	if err != nil {
		return err
	}
	defer func() {
		if srcErr, dbErr := m.Close(); srcErr != nil || dbErr != nil {
			err = errors.Join(err, srcErr, dbErr)
		}
	}()

	if upErr := m.Up(); upErr != nil && !errors.Is(upErr, migrate.ErrNoChange) {
		return upErr
	}
	return nil
}

func migrationsDir() string {
	_, thisFile, _, _ := runtime.Caller(0)
	return filepath.Join(filepath.Dir(thisFile), "..", "..", "migrations")
}

func truncate(tb testing.TB, st *store.Store) {
	tb.Helper()

	_, err := st.Pool().Exec(context.Background(),
		`TRUNCATE songs, search_words, people, genres, users, lists, list_items,
		          song_credits, song_genres, recordings, recording_credits,
		          song_popularity, song_clicks
		          RESTART IDENTITY CASCADE`)
	if err != nil {
		tb.Fatalf("truncate tables: %v", err)
	}
}
