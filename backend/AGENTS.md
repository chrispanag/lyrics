# Go and PostgreSQL

Register routes in `internal/api/server.go`, keep HTTP handling in
`internal/api` and write pgx queries in `internal/store`. Use the fixtures
and token issuer in `internal/testutil`.

- Triggers alone write `songs.slug`, `youtube_*`, `release_year` and `credits_text`.
- Keep SQL `app_slugify` aligned with `store.Slugify` and the first recording
  ordering in `attachRelations` aligned with `refresh_songs_denorm`.
- Applied migrations never rerun on edit. Add a migration for deployed changes.
  Check a fresh disposable database and test backfills with existing rows.

## Focused integration test

From the repository root run

```sh
make up
make test-backend GO_TEST_ARGS="-run ^TestSongSlugMatchesSlugify -v"
```

Standalone `go test` can skip integration tests when PostgreSQL is unreachable.
Make and CI set `REQUIRE_TEST_DATABASE=1` to fail instead. Use `make worktree-init`
before starting services in concurrent checkouts. Each checkout gets its own
PostgreSQL volume. Tests truncate fixtures in per-package databases, so avoid
simultaneous runs of the same package on the same server.
