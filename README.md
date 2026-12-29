# Songfolio

A multilingual song lyrics catalog: browse, search, and edit lyrics with rich
metadata, and collect songs into personal lists. It ships as
[songfolio.live](https://songfolio.live); the repository, the Go module and the
App Platform app are all still named `lyrics`.

- **Backend** — Go REST API, PostgreSQL
- **Frontend** — React + TypeScript, mobile-first
- **Auth** — [Prelude Auth](https://docs.prelude.so/auth/documentation/introduction),
  email and password

Guests can browse and search the whole catalog. Signed-in users build lists,
contributors add songs, admins manage everything.

The interface defaults to Greek. Guests and signed-in readers can switch
between Ελληνικά and English in Profile or on the sign-in screens. The
`songfolio-locale` cookie stores that browser’s choice for a year. It also
sets the server-rendered language, independently of song filters and lyrics.

The typed translations live in `web/src/i18n/el.ts` and `en.ts`. Use
`useMessages()` in client components and `await requestMessages()` on the
server. The shell and catalog use `useCommon()` with `common.el.ts` and
`common.en.ts` to keep other screens’ copy off the startup path. The offline
reader caches `web/public/offline.el.js` and `offline.en.js` with its shell.
Bump the reader version in `sw.js` when changing those files. The longer About, Privacy and API articles are in `articles.el.tsx`
and `articles.en.tsx` and stay on the server.

---

## Personal notes

Signed-in readers can add a private note to a song. **Lists → My notes** is a
permanent view of those songs, separate from ordinary lists and popularity
counts. The API checks that `{owner}` matches the verified account on every
request, including retries of offline changes.

After the first online sync, the browser keeps notes and song titles for offline
use. On HTTPS or localhost a service worker also makes the notes reader available
on a cold start. Songs in ordinary synced lists also include lyrics.
Changes sync on reconnect or the next signed-in visit. The last write received
by the server wins if the same song was edited on two devices.

## Codex Cloud quick start

On Linux x86-64 with Bash, Make, curl, tar, sha256sum, Node/npm and a running
Docker Compose v2 daemon, start a guest session from the checkout root.

```bash
make agent-dev       # bootstrap and serve http://127.0.0.1:5173
# Ctrl+C stops Next and the API. PostgreSQL stays available.
make agent-check     # bootstrap and run the complete lint and test targets
```

Both commands run `make agent-setup`. It caches Go, golangci-lint, Node and
pnpm under the ignored `.agent-tools/`, installs the frozen web lockfile and
uses system Chromium when available. Set `AGENT_CHROMIUM` to an absolute
browser path to override detection. Without Chromium, setup downloads the
Playwright headless shell. Inter ships with the web dependencies.

Existing `.worktree.local` settings supply the database, API and web ports.
Otherwise the bootstrap starts only the Compose database on port 5433. It creates
`lyrics_agent`, applies the embedded migrations and loads samples when the
songs table is empty. The guest API uses that database even if `.env` points
elsewhere. A local empty signing key set keeps authenticated requests disabled.
Next proxies browser API calls to the same origin it uses for server reads.
The API defaults to 18792 because Cloud reserves 8080. To change it, run
`AGENT_API_PORT=18793 make agent-dev`.

For the Lyrics Cloud environment, prepare the snapshot from a revision of
`main` that contains `scripts/agent-setup.sh`. Run the following in the setup
chat before saving for future chats. Use the same command for a startup
script if the environment supports one.

```bash
make -C /workspace/lyrics agent-setup
```

Setup needs a running Docker daemon and access to npm, Go modules,
dl.google.com, GitHub releases and Docker Hub on the first run. It stores
package and build caches under `.agent-tools/cache/` so the home directory
can stay read-only. Repeating setup starts PostgreSQL if needed and keeps
existing guest songs. For individual commands after setup, run
`source scripts/agent-env.sh` in each Bash shell.

## Quick start

Run `make doctor` with Python 3.11+ to check your local toolchain. It lists
missing prerequisites and exits unsuccessfully until they are available.
It does not install dependencies, start services or require Prelude credentials.
On a fresh checkout, install the web dependencies before installing Chromium.

See [AGENTS.md](AGENTS.md) for a map of the codebase, focused test commands
and shared skills. Edit skills under `.agents/skills/` and keep the links
in `.claude/skills/` pointing there. Run `make test-skills` for the offline
import tests using only the Python standard library.

```bash
cp .env.example .env      # then fill in the Prelude values (see below)
make up                   # start PostgreSQL
make seed                 # apply migrations and load sample songs
make api                  # run the API on :8080

# in a second terminal
make install && make web  # run the web app on :5173
```

The web app uses pnpm, at the version `packageManager` pins in
`web/package.json`. Node 26 ships no corepack, so install it once with
`npm install -g pnpm@<that version>`.

Next only exposes variables prefixed with `NEXT_PUBLIC_`, so `make web` maps
`PRELUDE_APP_ID` and `PRELUDE_SESSION_DOMAIN` across for you — there is no second
copy to keep in sync.

`make help` lists every target.

### Isolated development

Use the repository dev container on a compatible cloud or local host, or
start with Go from `backend/go.mod`, Node from `.node-version`, npm, Python
3.11+, Make, a C compiler, psql and Docker with Compose v2. Run `make bootstrap`
in a new checkout. It installs pinned tools under `.tools/bin`, downloads
Go modules, installs the frozen web dependencies and Chromium shell, then
starts PostgreSQL and runs the prerequisite checks. Make adds the local bin
directory to PATH. For direct commands use `export PATH="$PWD/.tools/bin:$PATH"`.
On Linux install missing browser libraries with
`(cd web && pnpm exec playwright install-deps chromium)`.

Bootstrap runs `make worktree-init` automatically. Run that target separately
if dependencies are already installed. The ignored `.worktree.local` file
selects a private Compose project, volume and available ports. It overrides
local database and origin settings from `.env` for Make. Read the file for
the assigned ports. Use Make to start and stop services so Compose receives
these settings. Run `make down` before retiring a checkout. The default
ports in the quick start apply to checkouts without this file.

For a demo without credentials or a database, install the web dependencies
and run `make demo`. Open the printed Storybook URL. Browse includes catalog,
contributor, loading and error examples. Lists and admin pages use fixture
users. These are isolated screens backed by MSW. Live sign-in and end-to-end
navigation still require the regular application.

### Testing from a phone

`make mobile` runs the same dev server, bound to every interface. Next does not
print the LAN URL the way Vite did, so open `http://$(ipconfig getifaddr
en0):5173` yourself. It differs from `make web` in one way: it clears
`NEXT_PUBLIC_API_BASE_URL`, so the app calls its own origin and the dev server
rewrites `/api` to the API over loopback — one origin, as in production, and no
CORS entry to add.

Pointing a phone straight at `:8080` instead does not work: macOS blocks
incoming connections to the unsigned binary `go run` builds, so the port answers
on localhost and hangs from the network. Approving it in System Settings →
Network → Firewall is only worth it to call the API without the app.

**Signing in will fail there.** A `http://<ip>` page is not a secure context, so
the browser withholds `crypto.subtle`, which the Prelude SDK needs to mint its
device key. Browsing, search, song pages and public lists all work; for the
signed-in surface, reach the dev server over HTTPS (a tunnel, or a locally
trusted certificate).

Without Prelude credentials the API refuses to start — see
[Prelude setup](#prelude-setup). The database, migrations, seed data, and the
whole backend test suite all work without them.

---

## Prelude setup

[Read the Prelude setup guide](docs/authentication.md)

## Architecture

[Read the architecture guide](docs/architecture.md)

## Installing Songfolio

Open **Profile → Install Songfolio** as a guest or signed-in reader. Profile
uses the browser prompt when available and loads instructions on demand if
the browser already fired the event or does not provide it. Standalone
windows hide the action. An ordinary browser tab may still show it if the
browser does not report an existing installation. Your lists sync automatically after sign-in.

### Production checks

From `web/`, run `pnpm build && pnpm benchmark` with Playwright Chromium
installed. Leave ports 4197 and 4198 free and `NEXT_PUBLIC_API_BASE_URL` unset.
The benchmark serves a fixed guest catalog, discards a warm-up and reports
medians over five fresh contexts. Set `SAMPLES=11` for a longer comparison.
Each context loads Browse twice, searches, then opens a song. JS and CSS
are decoded resource bytes. Search includes debounce. Interaction is the
longest observed event duration during that short flow, a lab proxy for INP.
Compare the same machine and browser. CI checks the payload and API budgets
and uses wider timing limits for shared runners. Pull requests also run the
same benchmark on the base commit to account for platform differences in
layout shift. The median must stay below 0.003 and within 0.0002 of the base.

Before releasing, install from Safari on iPhone and Chrome on Android.
Check the icon, splash, status bar and safe areas in both themes. Sign in
inside the app, quit and relaunch, then verify the session, a list, a song
deep link and the return from YouTube. Browser tests simulate standalone
display and do not exercise the operating system's installation flow.

### Offline reading

After your first verified sign-in on each device, Songfolio syncs your
public and private lists and their lyrics in the background. Allow the first
sync to finish while connected. Installed apps can have separate storage
from ordinary tabs. Open or reload Songfolio offline to read the last
complete copy and search list names, titles, credits and lyrics. You can edit personal notes offline. List changes, video and the rest of the catalog require a connection.

The online app refreshes on sign-in, successful mutations and reconnect.
Returning to a visible tab refreshes a copy older than a minute. A sync
reads at most three details at once, reuses unchanged lyrics by song ID and
update time, and replaces the account’s IndexedDB snapshot in one transaction.
Signing out or switching accounts clears the previous copy. Sign out before
sharing a device. Browser storage limits and eviction can affect availability.

The reader needs HTTPS or localhost. Bump the cache version in `public/sw.js`
when changing `offline.html`, `offline.css`, `offline.js` or `list-cache.js`.
Only those four static assets go in Cache Storage. A failed document request
opens the reader. API traffic, mutations and Next data bypass this fallback.

Run `WITH_WORKER=1 pnpm benchmark -g 'production catalog'` after
`pnpm build` to measure a browser with the service worker active. The
ordinary benchmark checks guest startup and uses a local account fixture
to test sync, offline launch, account isolation and interrupted updates.

## Roles

| | Guest | User | Contributor | Admin |
|---|:-:|:-:|:-:|:-:|
| Browse and search | ✓ | ✓ | ✓ | ✓ |
| Create and manage lists | | ✓ | ✓ | ✓ |
| Reorder, share and copy lists | | ✓ | ✓ | ✓ |
| Add songs | | | ✓ | ✓ |
| Edit **own** songs | | | ✓ | ✓ |
| Edit and delete **any** song | | | | ✓ |
| Manage people, genres, users | | | | ✓ |

The last admin cannot be demoted or deleted, since that would leave the
platform with no way to appoint another.

---

## API

[Read the API guide](docs/api.md)

## Testing

```bash
make test
make lint
make lint-comments
make format
make check
```

`make check` runs lint and tests. `make lint` includes the repository-wide
comment ban. Run `make lint-comments` separately with Python 3.11 or 3.12
and venv installed. The first run installs the parsers in `.comment-lint/`.
Keep essential contributor guidance in [AGENTS.md](AGENTS.md).

Backend integration tests run against a real PostgreSQL, because everything
they cover — the generated search vector, the denormalization triggers,
`ts_headline`, spelling lookup and ranking — lives in the database and cannot be exercised
by a fake. Each test binary gets its own database (`go test ./...` runs packages
in parallel, and a shared one means each package truncates the other's fixtures
mid-test). Standalone Go tests can skip without PostgreSQL. CI and
`make test-backend` set `REQUIRE_TEST_DATABASE=1` to fail if it is unreachable.

Token verification is tested against a locally generated key set served by
`httptest`, which is the only way to produce expired, wrong-issuer, and
`alg: none` tokens on demand.

See [Performance measurements](PERFORMANCE.md) for before-and-after results,
repeatable API and browser tests, cache behavior and timing instrumentation.

### Running the end-to-end tests

Browsers are downloaded separately, once:

```bash
cd web && pnpm exec playwright install chromium
make e2e
```

The guest-browsing specs need only a running stack with seeded data. The
signed-in spec talks directly to the session domain from the browser — the SDK
owns the session and never routes through our API, so it
cannot be stubbed. Its account must already be **verified**, or the run stops
on the verification screen with a code only a human inbox can supply. It skips
itself unless you provide real credentials:

```bash
NEXT_PUBLIC_PRELUDE_APP_ID=... E2E_USER_EMAIL=... E2E_USER_PASSWORD=... make e2e
```

Point the suite at an already-running stack with `E2E_BASE_URL=http://localhost:5173`;
otherwise Playwright starts its own dev server — which under Next answers that
URL before it has compiled the page, so the first request is slow and the wait
is correspondingly long. Reusing a warm server is much quicker.

For the production performance checks, set `E2E_PRODUCTION=1` alongside
`E2E_BASE_URL` pointing to a seeded production build. See the
[browser test setup](PERFORMANCE.md#how-to-repeat-the-checks) for the commands.

---

## Importing the old catalog

[Import the old catalog](docs/catalog-import.md)

## Deploying to DigitalOcean App Platform

[Deploy to DigitalOcean App Platform](docs/deployment.md)

## Layout

```
.do/
  app.yaml           App Platform spec (see "Deploying to DigitalOcean")
backend/
  cmd/api/           entry point, graceful shutdown, -healthcheck probe
  cmd/migrate/       applies the embedded migrations; the pre-deploy job
  cmd/import-songs/  NDJSON catalog loader (see "Importing the old catalog")
  internal/
    api/             routing, request decoding, authorization, error mapping
    auth/            JWKS verification, middleware, JIT provisioning
    prelude/         Management API client (+ fake)
    store/           hand-written pgx queries, search
    config/ httpx/ testutil/
  migrations/        golang-migrate SQL, plus seed.sql
web/
  next.config.ts     security headers; the dev-only /api rewrite
  src/
    app/             the Next App Router tree: root layout (head, metadata,
                     the no-flash theme script, providers), and one thin
                     page per screen, grouped by the chrome around it
    api/             typed fetch client, TanStack Query hooks
    auth/            Prelude session provider
    components/      layout, primitives, song card, autocomplete
    routes/          browse, detail, editor, lists, auth, admin
    lib/ test/
  e2e/               Playwright specs
scripts/
  export-old-db.sql       old catalog -> NDJSON
  migrate-from-old-db.sh  export + load, in one command
  deploy-do.sh            render .do/app.yaml with secrets, create or update
```

### Notes on the implementation

- **Queries are hand-written against pgx rather than generated.** Most of the
  query surface is dynamic — composable filters, a blended relevance ranking —
  which code generators model poorly.
- **Handlers return errors.** `httpx.Handler` renders them, so the response
  envelope is consistent by construction rather than by convention.
- **`created_by` is nullable.** Catalog content outlives the account that
  entered it; deleting a user leaves their songs in place.
