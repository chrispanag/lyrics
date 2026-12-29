# Songfolio

Read [CLAUDE.md](CLAUDE.md) for the repository conventions and [web/AGENTS.md](web/AGENTS.md) before editing the frontend.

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
