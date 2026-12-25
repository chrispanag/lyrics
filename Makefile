.DEFAULT_GOAL := help

# Load .env if present so DATABASE_URL and the Prelude settings are available
# to every target without repeating them on the command line.
ifneq (,$(wildcard .env))
include .env
export
endif

DATABASE_URL ?= postgres://lyrics:lyrics@localhost:5433/lyrics?sslmode=disable
MIGRATIONS   := backend/migrations
export PATH := $(CURDIR)/.tools/bin:$(PATH)
WEB_PORT ?= 5173
DEMO_PORT ?= 6006
-include .worktree.local

.PHONY: worktree-init bootstrap demo
worktree-init: ## Allocate checkout-specific ports and a private Compose project
	python3 scripts/worktree.py

bootstrap: ## Install project dependencies and start a private test database
	bash scripts/bootstrap.sh
	$(MAKE) up doctor

demo: ## Explore fixture-backed pages without Prelude or PostgreSQL
	@echo "Open http://localhost:$(DEMO_PORT)/?path=/story/pages-browse--catalog"
	cd web && env -u NEXT_PUBLIC_API_BASE_URL pnpm exec storybook dev --host 127.0.0.1 --exact-port -p $(DEMO_PORT) --no-open

.PHONY: check-fast check-backend check-web check-production check-changed
check-fast: ## Run Go unit packages and web unit tests without Docker
	cd backend && go test ./internal/auth ./internal/config ./internal/httpx ./internal/imaging ./internal/prelude
	cd web && pnpm run test

check-backend: lint-backend test-backend ## Lint, test and build Go
	cd backend && go build ./...

check-web: lint-web test-web ## Run web lint, coverage and browser stories

check-production: ## Build the web app and check bundles and performance
	cd web && pnpm run build && pnpm run test:bundles && pnpm run benchmark && WITH_WORKER=1 pnpm run benchmark -g 'production catalog'

BASE ?= origin/main
.PHONY: check-architecture test-contracts
check-architecture: ## Check App Router boundaries and offline version against BASE
	python3 scripts/check-architecture.py "$(BASE)"

test-contracts: up ## Exercise shared video fixtures and song responses on both stacks
	cd backend && REQUIRE_TEST_DATABASE=1 go test ./internal/api ./cmd/import-songs -run 'TestSharedVideoLinks|TestSongDetailContract|TestASongAnswersAtItsSlugAndItsID' -count=1
	cd web && pnpm run test src/api/contracts.test.ts

check-changed: check-architecture ## Select checks against BASE, including local and untracked changes
	@python3 scripts/check-changed.py "$(BASE)"

.PHONY: help
help: ## Show this help
	@grep -hE '^[a-zA-Z_-]+:.*?## ' $(MAKEFILE_LIST) \
		| awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-16s\033[0m %s\n", $$1, $$2}'

.PHONY: doctor
doctor: ## Check local development prerequisites without installing anything
	@command -v python3 >/dev/null || { echo "Install Python 3.11+ to run doctor"; exit 1; }
	python3 scripts/doctor.py

.PHONY: test-skills
test-skills: ## Run offline agent skill regression tests
	@for skill in ship-pr songfolio-import trim-comments add-api-endpoint database-migration add-ui-feature; do \
		test .claude/skills/$$skill/SKILL.md -ef .agents/skills/$$skill/SKILL.md || \
			{ echo "Broken shared skill link: $$skill"; exit 1; }; \
	done
	python3 -B -m unittest discover -s .agents/skills/songfolio-import/scripts -p 'test_*.py'

.PHONY: up
up: ## Start Postgres and wait for it to accept connections
	docker compose up -d --wait --wait-timeout 90 db

.PHONY: up-all
# The API does not migrate on boot, so a fresh volume leaves it serving 500s
# behind a health check that only pings. `seed` runs migrations first.
up-all: ## Start every service (db, api, web) in Docker, then migrate and seed
	docker compose up -d --build
	$(MAKE) seed

.PHONY: down
down: ## Stop all services
	docker compose down

.PHONY: clean
clean: ## Stop services and delete the database volume
	docker compose down -v

.PHONY: logs
logs: ## Follow service logs
	docker compose logs -f

.PHONY: migrate
migrate: up ## Apply all pending migrations
	migrate -path $(MIGRATIONS) -database "$(DATABASE_URL)" up

.PHONY: migrate-down
migrate-down: ## Roll back the most recent migration
	migrate -path $(MIGRATIONS) -database "$(DATABASE_URL)" down 1

.PHONY: migrate-status
migrate-status: ## Show the current schema version
	migrate -path $(MIGRATIONS) -database "$(DATABASE_URL)" version

.PHONY: seed
seed: migrate ## Load sample songs (Greek and English)
	psql "$(DATABASE_URL)" -v ON_ERROR_STOP=1 -f $(MIGRATIONS)/seed.sql

.PHONY: migrate-catalog
# Two stages so the exported NDJSON survives a failed load: the old database is
# behind a trusted-sources firewall and may not be reachable on a second try.
migrate-catalog: migrate ## Import the song catalog from the old database (needs OLD_DATABASE_URL)
	OUT="$(OUT)" ./scripts/migrate-from-old-db.sh $(ARGS)

.PHONY: import-songs
# The path is made absolute before the `cd`, so FILE can be given either
# relative to the repository root or as an absolute path.
import-songs: migrate ## Load songs from an existing NDJSON export (FILE=songs.ndjson)
	cd backend && go run ./cmd/import-songs \
		-database-url "$(DATABASE_URL)" -file "$(abspath $(or $(FILE),songs.ndjson))" $(ARGS)

.PHONY: db-reset
db-reset: ## Drop and rebuild the schema, then reseed
	psql "$(DATABASE_URL)" -q -c 'DROP SCHEMA public CASCADE; CREATE SCHEMA public;'
	$(MAKE) seed

.PHONY: psql
psql: ## Open a psql shell
	psql "$(DATABASE_URL)"

.PHONY: api
api: migrate ## Run the API locally
	cd backend && DATABASE_URL="$(DATABASE_URL)" go run ./cmd/api

.PHONY: test-backend
# A failed connection must never turn into a passing run of skipped tests.
test-backend: up ## Run backend tests with the race detector
	cd backend && REQUIRE_TEST_DATABASE=1 go test ./... -count=1 -race $(GO_TEST_ARGS)

.PHONY: lint-backend
# CI's golangci-lint pin is the one version; a different local binary is
# refused rather than trusted, since rules change between releases and an older
# build refuses a module targeting a newer Go outright.
lint-backend: ## Check formatting and lint the backend
	@cd backend && unformatted=$$(gofmt -l .) && if [ -n "$$unformatted" ]; then \
		echo "These files need gofmt (run: gofmt -w backend):"; echo "$$unformatted"; exit 1; fi
	@want=$$(sed -n '/golangci-lint-action@/,/version:/s/^ *version: v\(.*\)$$/\1/p' .github/workflows/ci.yml); \
	have=$$(golangci-lint version --short 2>/dev/null); \
	if [ -z "$$want" ]; then \
		echo "Could not read the golangci-lint pin from .github/workflows/ci.yml." >&2; exit 1; \
	fi; \
	if [ "$$have" != "$$want" ]; then \
		echo "golangci-lint $${have:-is missing}; CI runs v$$want (.github/workflows/ci.yml)." >&2; \
		echo "Install it: go install github.com/golangci/golangci-lint/v2/cmd/golangci-lint@v$$want" >&2; exit 1; \
	fi
	cd backend && golangci-lint run ./... && go vet ./...

.PHONY: web
# Next exposes only NEXT_PUBLIC_ variables, so .env values are mapped here. A new
# variable needs every mapping listed in the root AGENTS.md.
web: ## Run the web dev server
	cd web && NEXT_PUBLIC_PRELUDE_APP_ID="$(PRELUDE_APP_ID)" \
		NEXT_PUBLIC_PRELUDE_SDK_KEY="$(PRELUDE_SDK_KEY)" \
		NEXT_PUBLIC_PRELUDE_SESSION_DOMAIN="$(PRELUDE_SESSION_DOMAIN)" \
		NEXT_PUBLIC_PRELUDE_OTP_LOGIN_CONFIG_ID="$(PRELUDE_OTP_LOGIN_CONFIG_ID)" pnpm exec next dev -p $(WEB_PORT) -H 0.0.0.0

.PHONY: mobile
# Open this machine's LAN IP on :5173 (`ipconfig getifaddr en0`). Emptying
# NEXT_PUBLIC_API_BASE_URL sends API calls through the rewrite in next.config.ts.
# Sign-in fails here: plain HTTP on a LAN IP is not a secure context, so there is
# no crypto.subtle for the Prelude SDK.
mobile: ## Run the web dev server for testing from a phone on this network
	cd web && NEXT_PUBLIC_API_BASE_URL= NEXT_PUBLIC_PRELUDE_APP_ID="$(PRELUDE_APP_ID)" \
		NEXT_PUBLIC_PRELUDE_SDK_KEY="$(PRELUDE_SDK_KEY)" \
		NEXT_PUBLIC_PRELUDE_SESSION_DOMAIN="$(PRELUDE_SESSION_DOMAIN)" \
		NEXT_PUBLIC_PRELUDE_OTP_LOGIN_CONFIG_ID="$(PRELUDE_OTP_LOGIN_CONFIG_ID)" pnpm exec next dev -p $(WEB_PORT) -H 0.0.0.0

.PHONY: install
install: ## Install frontend dependencies
	cd web && pnpm install

.PHONY: test-web
# With coverage, as CI runs it, so a floor in vitest.config.ts fails here too.
# The stories run in a headless Chromium: `pnpm exec playwright install chromium`
# once, if `make e2e` has never been run on this machine.
test-web: ## Run frontend unit tests with coverage, then every story as a test
	cd web && pnpm run test:coverage $(VITEST_ARGS) && pnpm run test:stories

.PHONY: storybook
storybook: ## Run Storybook on :6006
	cd web && pnpm run storybook

.PHONY: lint-web
lint-web: ## Typecheck, lint and check formatting of the frontend
	cd web && pnpm run typecheck && pnpm run lint

.PHONY: format
format: ## Format both stacks (gofmt, Biome)
	gofmt -w backend
	cd web && pnpm run format

.PHONY: icons
# web/icons is a pnpm project of its own; its package.json says why.
icons: ## Regenerate the app icons and og card from web/icons/*.svg
	cd web/icons && pnpm install --frozen-lockfile && node generate.mjs

.PHONY: e2e
# Playwright starts its own `pnpm exec next dev -p $(WEB_PORT) -H 0.0.0.0`, so the session domain has to be mapped
# here too: without it the browser signs in against the default host while the
# API expects the custom issuer, and every signed-in spec fails on a valid login.
e2e: ## Run the Playwright smoke suite (needs Prelude credentials, see README)
	cd web && NEXT_PUBLIC_PRELUDE_SESSION_DOMAIN="$(PRELUDE_SESSION_DOMAIN)" pnpm run e2e

.PHONY: deploy-check
deploy-check: ## Validate .do/app.yaml against the DigitalOcean API, changing nothing
	./scripts/deploy-do.sh --validate

.PHONY: deploy
deploy: ## Create or update the DigitalOcean app from .do/app.yaml
	./scripts/deploy-do.sh

.PHONY: test
test: test-backend test-web ## Run all tests

.PHONY: lint
lint: lint-backend lint-web ## Lint everything

.PHONY: check
check: lint test ## Lint and test everything

DB_PORT ?= 5433
agent-setup agent-dev agent-check: export DB_PORT := $(DB_PORT)
agent-dev: export WEB_PORT := $(WEB_PORT)

.PHONY: agent-setup agent-dev agent-check
agent-setup: ## Install Cloud tools and prepare the isolated guest database
	bash scripts/agent-setup.sh

agent-dev: agent-setup ## Start the guest API and Next.js without Prelude credentials
	bash -c 'source scripts/agent-env.sh && exec node scripts/agent-dev.mjs'

agent-check: agent-setup ## Run checks sequentially with two Vitest workers
	bash -c 'source scripts/agent-env.sh && exec $(MAKE) -j1 check VITEST_ARGS=--maxWorkers=2 TEST_DATABASE_URL=postgres://lyrics:lyrics@127.0.0.1:$(DB_PORT)/lyrics?sslmode=disable'
