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
(cd backend && go test ./internal/store -run '^TestSongSlugMatchesSlugify$' -count=1 -v)
```

Check for skips. Database tests skip when PostgreSQL is unreachable, even if
the command succeeds. `TEST_DATABASE_URL` overrides the local default. Use a
test server that allows database creation. Tests truncate fixtures in stable
per-package databases, so avoid concurrent runs of the same package on one
server. Finish with `make lint-backend test-backend` for lint and race checks.
