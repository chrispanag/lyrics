.DEFAULT_GOAL := help

ifneq (,$(wildcard .env))
include .env
export
endif

DATABASE_URL ?= postgres://lyrics:lyrics@localhost:5433/lyrics?sslmode=disable
MIGRATIONS   := backend/migrations

.PHONY: help
help:
	@printf "  \033[36m%-16s\033[0m %s\n" 'help' 'Show this help' \
		'up' 'Start Postgres and wait for it to accept connections' \
		'up-all' 'Start every service (db, api, web) in Docker, then migrate and seed' \
		'down' 'Stop all services' \
		'clean' 'Stop services and delete the database volume' \
		'logs' 'Follow service logs' \
		'migrate' 'Apply all pending migrations' \
		'migrate-down' 'Roll back the most recent migration' \
		'migrate-status' 'Show the current schema version' \
		'seed' 'Load sample songs (Greek and English)' \
		'migrate-catalog' 'Import the song catalog from the old database (needs OLD_DATABASE_URL)' \
		'import-songs' 'Load songs from an existing NDJSON export (FILE=songs.ndjson)' \
		'db-reset' 'Drop and rebuild the schema, then reseed' \
		'psql' 'Open a psql shell' \
		'api' 'Run the API locally' \
		'test-backend' 'Run backend tests with the race detector' \
		'lint-backend' 'Check formatting and lint the backend' \
		'web' 'Run the web dev server' \
		'mobile' 'Run the web dev server for testing from a phone on this network' \
		'install' 'Install frontend dependencies' \
		'test-web' 'Run frontend unit tests with coverage, then every story as a test' \
		'storybook' 'Run Storybook on :6006' \
		'lint-web' 'Typecheck, lint and check formatting of the frontend' \
		'format' 'Format both stacks (gofmt, Biome)' \
		'icons' 'Regenerate the app icons and og card from web/icons/*.svg' \
		'e2e' 'Run the Playwright smoke suite (needs Prelude credentials, see README)' \
		'deploy-check' 'Validate .do/app.yaml against the DigitalOcean API, changing nothing' \
		'deploy' 'Create or update the DigitalOcean app from .do/app.yaml' \
		'test' 'Run all tests' \
		'lint-comments' 'Reject comments across the repository' \
		'lint' 'Lint everything' \
		'check' 'Lint and test everything'

.PHONY: up
up:
	docker compose up -d db
	@printf 'waiting for postgres'
	@until docker compose exec -T db pg_isready -U lyrics -d lyrics >/dev/null 2>&1; do \
		printf '.'; sleep 1; \
	done
	@echo ' ready'

.PHONY: up-all
up-all:
	docker compose up -d --build
	$(MAKE) seed

.PHONY: down
down:
	docker compose down

.PHONY: clean
clean:
	docker compose down -v

.PHONY: logs
logs:
	docker compose logs -f

.PHONY: migrate
migrate: up
	migrate -path $(MIGRATIONS) -database "$(DATABASE_URL)" up

.PHONY: migrate-down
migrate-down:
	migrate -path $(MIGRATIONS) -database "$(DATABASE_URL)" down 1

.PHONY: migrate-status
migrate-status:
	migrate -path $(MIGRATIONS) -database "$(DATABASE_URL)" version

.PHONY: seed
seed: migrate
	psql "$(DATABASE_URL)" -v ON_ERROR_STOP=1 -f $(MIGRATIONS)/seed.sql

.PHONY: migrate-catalog
migrate-catalog: migrate
	OUT="$(OUT)" ./scripts/migrate-from-old-db.sh $(ARGS)

.PHONY: import-songs
import-songs: migrate
	cd backend && go run ./cmd/import-songs \
		-database-url "$(DATABASE_URL)" -file "$(abspath $(or $(FILE),songs.ndjson))" $(ARGS)

.PHONY: db-reset
db-reset:
	psql "$(DATABASE_URL)" -q -c 'DROP SCHEMA public CASCADE; CREATE SCHEMA public;'
	$(MAKE) seed

.PHONY: psql
psql:
	psql "$(DATABASE_URL)"

.PHONY: api
api: migrate
	cd backend && DATABASE_URL="$(DATABASE_URL)" go run ./cmd/api

.PHONY: test-backend
test-backend: up
	cd backend && go test ./... -count=1 -race

.PHONY: lint-backend
lint-backend:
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
web:
	cd web && NEXT_PUBLIC_PRELUDE_APP_ID="$(PRELUDE_APP_ID)" \
		NEXT_PUBLIC_PRELUDE_SDK_KEY="$(PRELUDE_SDK_KEY)" \
		NEXT_PUBLIC_PRELUDE_SESSION_DOMAIN="$(PRELUDE_SESSION_DOMAIN)" \
		NEXT_PUBLIC_PRELUDE_OTP_LOGIN_CONFIG_ID="$(PRELUDE_OTP_LOGIN_CONFIG_ID)" pnpm run dev

.PHONY: mobile
mobile:
	cd web && NEXT_PUBLIC_API_BASE_URL= NEXT_PUBLIC_PRELUDE_APP_ID="$(PRELUDE_APP_ID)" \
		NEXT_PUBLIC_PRELUDE_SDK_KEY="$(PRELUDE_SDK_KEY)" \
		NEXT_PUBLIC_PRELUDE_SESSION_DOMAIN="$(PRELUDE_SESSION_DOMAIN)" \
		NEXT_PUBLIC_PRELUDE_OTP_LOGIN_CONFIG_ID="$(PRELUDE_OTP_LOGIN_CONFIG_ID)" pnpm run dev

.PHONY: install
install:
	cd web && pnpm install

.PHONY: test-web
test-web:
	cd web && pnpm run test:coverage && pnpm run test:stories

.PHONY: storybook
storybook:
	cd web && pnpm run storybook

.PHONY: lint-web
lint-web:
	cd web && pnpm run typecheck && pnpm run lint

.PHONY: format
format:
	gofmt -w backend
	cd web && pnpm run format

.PHONY: icons
icons:
	cd web/icons && pnpm install --frozen-lockfile && node generate.mjs

.PHONY: e2e
e2e:
	cd web && NEXT_PUBLIC_PRELUDE_SESSION_DOMAIN="$(PRELUDE_SESSION_DOMAIN)" pnpm run e2e

.PHONY: deploy-check
deploy-check:
	./scripts/deploy-do.sh --validate

.PHONY: deploy
deploy:
	./scripts/deploy-do.sh

.PHONY: test
test: test-backend test-web

.comment-lint/installed: scripts/requirements-lint.txt
	python3 -m venv .comment-lint
	.comment-lint/bin/python -m pip install -r $<
	touch $@

.PHONY: lint-comments
lint-comments: .comment-lint/installed
	.comment-lint/bin/python -m unittest discover -s scripts -p test_lint_comments.py
	.comment-lint/bin/python scripts/lint_comments.py

.PHONY: lint
lint: lint-comments lint-backend lint-web

.PHONY: check
check: lint test
