# Songfolio

Multilingual song lyrics catalog (Greek + English) at `songfolio.live`: a Go
REST API with PostgreSQL, a Next.js (App Router) frontend, and authentication
through Prelude Auth. The repository, Go module and web package are still named
`lyrics`. `README.md` covers setup, Prelude configuration, the API, the catalog
import and deployment.

## Layout

```
backend/
  cmd/api, cmd/migrate, cmd/import-songs   entry points
  internal/api        HTTP handlers and router (server.go)
  internal/store      pgx queries (hand-written)
  internal/auth       Prelude token verification
  internal/prelude    Prelude Management API client
  internal/httpx      handler/error envelope, client IP
  internal/imaging    avatar normalization
  internal/testutil   test DB, token issuer, fixtures
  migrations/         SQL migrations (embedded via embed.go)
web/
  src/app/            App Router routes including (auth), (shell)/(plain) and (shell)/(reader)
  src/routes/         screen components rendered by each page.tsx
  src/components/     shared UI
  src/lib/            helpers; navigation.tsx is the routing seam
  src/api/            client.ts (fetch) and hooks.ts (React Query)
  src/auth/           auth provider and Prelude SDK session
  src/test/           MSW handlers, TestProviders, TestRouter, TestApp
  e2e/                Playwright
  icons/              icon sources and generator (make icons)
.do/app.yaml, scripts/deploy-do.sh   DigitalOcean App Platform
```

## Start here

Read [backend conventions](backend/AGENTS.md) for Go or migrations. For web
work read [Next.js instructions](web/AGENTS.md) and [frontend conventions](web/src/AGENTS.md).
Next regenerates web/AGENTS.md and web/CLAUDE.md. Leave those files intact.

In [Codex Cloud](README.md#codex-cloud-quick-start), start each development
session with `make agent-setup` from the checkout root. This restores missing
tools and starts the guest database even if the Cloud snapshot is cold.
Skip setup for inspection-only tasks or when the user asks to check the
initial state first. If starting with `make agent-dev` (guest session) or
`make agent-check` (sequential lint and tests), setup runs automatically.
For focused commands after setup, run `source scripts/agent-env.sh` in each
Bash shell. Avoid concurrent builds during browser tests.

Run commands from the repository root. Start with `make doctor` for local
prerequisites and `make help` for targets. See [Quick start](README.md#quick-start)
for setup. Use `make up` for PostgreSQL on port 5433, `make seed` for sample
songs, `make api` for port 8080 and `make web` for port 5173. Use `make mobile`
for LAN testing and `make icons` to regenerate the app icons.

Worktrees don't inherit the ignored `.env`. Supply required values through
the environment. Never print or commit credentials. Check the target database
before seeding or migrating. Avoid `make clean` (deletes the database volume)
and `make db-reset` (drops the schema) on shared or valuable data.

## Cross-stack rules

- Every song API route accepts both slugs and UUIDs. Build and parse song
  addresses through `web/src/lib/listContext.ts`.
- Keep `extractVideoId`, `parseYouTubeURL` and the importer's `youTubeVideoID` in sync.
- The API omits zero `song_count` values. Treat absence as zero.
- Lyrics are user input. Preserve `⟦…⟧` snippet markers and use `scriptBody`
  for JSON-LD. Never render user text as HTML.
- Map new public settings through both web and mobile in `Makefile`,
  `docker-compose.yml`, `web/Dockerfile` and `scripts/deploy-do.sh`.

Use [isolated development](README.md#isolated-development) for parallel work.
`make bootstrap` prepares a checkout, `make demo` serves mock pages.
Use `make check-fast` for selected Go unit packages and web unit tests,
`make check-changed BASE=origin/main` for checks selected from the diff
(use the immediate parent branch for a stack), and `make check-production`
for production web checks.

## Contracts and architecture

- [API details](docs/api.md) and [OpenAPI](contracts/openapi.json) cover the
  song response. The schema describes a minimum subset. Keep required string
  fields consistent with the HTTP handler and `makeSong` in the MSW fixtures.
- `contracts/youtube.json` contains shared input and expected ID pairs.
  Empty output means rejection. Add cases to this common subset alongside
  parser-specific tests. Run `make test-contracts` for Go and web checks.
- See [architecture and search](docs/architecture.md) for indexing and ranking.
  `make check-architecture BASE=origin/main` checks loading boundaries and
  reader asset versioning. Use the stack parent as BASE when applicable.

## Verify changes

| Changed area | Local checks |
| --- | --- |
| Go or SQL | `make check-backend` |
| Web | `make check-web` |
| Both stacks | `make check` |
| Agent skills | `make test-skills` |

Add regression tests for changed behavior. Run focused tests while iterating
and the relevant checks before handing off. Inspect the diff and report skipped
or blocked checks. `make format` rewrites both stacks.

CI also builds binaries and images and tests production web performance
(see [PERFORMANCE.md](PERFORMANCE.md)). Authenticated `make e2e` needs
[Prelude credentials](README.md#running-the-end-to-end-tests).

## Shared skills

Use `add-api-endpoint`, `database-migration` and `add-ui-feature` for their
respective workflows. See [.agents/skills](.agents/skills) for catalog imports (`songfolio-import`),
comment cleanup (`trim-comments`) and the explicit `ship-pr` workflow, which
includes pushing and merging. Use the latter only on user request.

## Source policy

Keep code and configuration free of comments, docstrings and inline lint suppressions. Put durable instructions here and express behavior in tests. Run `make lint-comments` from the repository root with Python 3.11 or 3.12 and venv available. Preserve the migration embed directive, executable shebangs and Go module dependency markers.

## Access and privacy

- Reject invalid credentials even on guest routes. Identify accounts by Prelude `sub`, falling back to `user_id` only if absent. Load privileges from the database. Keep the management key server-side. Configure the issuer and JWKS endpoint together.
- Trust a client IP header only when the upstream proxy overwrites it.
- Write the avatar and its version timestamp in one transaction.
- Check ownership against the authenticated account on every write. Hide private lists from other users and public indexes. Keep offline changes scoped to their owner, preserve unsynced edits across sign-out and reject stale replies after account changes.
- Keep lyrics, private notes, tokens and SQL arguments out of logs. Return generic errors to clients.

## Catalog changes

- Preserve stable slugs. Reserve new static song routes in both slug generators. Only turn an explicit missing-record response into a 404.
- Keep `app_norm` and `app_simple` equivalent. Reindex affected indexes after changes to the unaccent dictionary.
- Load full song details before editing. Preserve omitted fields and recording performers. Allow a legacy invalid link only when it already belongs to that song and is unchanged.
- Review potential duplicates manually. Preserve reviewed lyric edits and distinct credit roles. Require authorization and a successful preflight in the same session before applying a reviewed import.

## Frontend contracts

- Keep Storybook's aliases and API origin aligned with Vitest and the mock handlers. Serve the mock worker only in Storybook.
- Update the Go snippet delimiters and the frontend parser together. Keep the font-size steps in `web/src/styles/index.css` aligned with `FONT_SIZES`.
- Preserve keyboard access and zoom. Keep focused controls and open menu triggers visible when hiding navigation bars.
- Keep raster icon sources opaque and square. Run `make icons` after changing those sources.
- Register server-only unit tests in `nodeTests` in `web/vitest.config.ts`. Use `pnpm test` in `web/` to run both unit projects.
