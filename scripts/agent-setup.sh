#!/usr/bin/env bash
# Bootstrap a Linux x86-64 Cloud checkout without changing system packages.
set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/agent-env.sh
tools=$PWD/.agent-tools
mkdir -p "$tools/bin"
if [[ $(uname -sm) != "Linux x86_64" ]]; then
  echo 'Use the README quick start outside Linux x86-64.' >&2
  exit 1
fi
docker compose version
docker info >/dev/null

# Keep archive checksums paired with the versions in go.mod and CI.
go_version=1.27.0
lint_version=2.16.0
if ! grep -Fxq "go $go_version" backend/go.mod ||
   ! grep -Fq "version: v$lint_version" .github/workflows/ci.yml; then
  echo 'Update Go/lint pins and checksums in scripts/agent-setup.sh' >&2
  exit 1
fi

download() {
  local archive
  archive=$(mktemp "$tools/archive.XXXXXXXX")
  curl --fail --silent --show-error --location --retry 3 "$1" -o "$archive"
  echo "$2  $archive" | sha256sum --check
  tar -xzf "$archive" -C "$tools" "${@:3}"
  unlink "$archive"
}

if [[ $("$tools/go/bin/go" version 2>/dev/null || true) != "go version go$go_version linux/amd64" ]]; then
  # Never unpack a new Go release over a previous toolchain.
  if [[ -e $tools/go ]]; then
    mv "$tools/go" "$(mktemp -d "$tools/old-go.XXXXXXXX")/"
  fi
  download "https://dl.google.com/go/go$go_version.linux-amd64.tar.gz" \
    675c26c449cbb18fc24b74650de1eabbae6e16f64326fd85a283fb3b58280685
fi
if [[ $("$tools/bin/golangci-lint" version --short 2>/dev/null || true) != "$lint_version" ]]; then
  name=golangci-lint-$lint_version-linux-amd64
  download "https://github.com/golangci/golangci-lint/releases/download/v$lint_version/$name.tar.gz" \
    9bb2f6f4a1d527a30f4dbf185efcb6435e86578f3bef62eb0a476467ca15e758 "$name/golangci-lint"
  mv "$tools/$name/golangci-lint" "$tools/bin/"
fi
node_version=26.15.1
pnpm_pin=$(node -p "require('./web/package.json').packageManager")
[[ $node_version == "$(cat .node-version)".* ]] || { echo 'Update node_version' >&2; exit 1; }
if [[ $("$tools/node_modules/.bin/node" -v 2>/dev/null || true) != "v$node_version" ||
      $("$tools/node_modules/.bin/pnpm" -v 2>/dev/null || true) != "${pnpm_pin#pnpm@}" ]]; then
  npm install --prefix "$tools" --ignore-scripts --no-audit --no-fund \
    "node-linux-x64@$node_version" "$pnpm_pin"
fi
hash -r
(cd web && pnpm install --frozen-lockfile)
if [[ -z $AGENT_CHROMIUM ]]; then
  (cd web && pnpm exec playwright install --only-shell chromium)
fi

# Use only the Compose database, regardless of DATABASE_URL in the user's .env.
docker compose up -d --wait --wait-timeout 60 db
psql_local() {
  docker compose exec -T db psql -X -U lyrics -v ON_ERROR_STOP=1 "$@"
}
psql_local -d lyrics <<'SQL'
SELECT 'CREATE DATABASE lyrics_agent'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'lyrics_agent') \gexec
SQL
export DATABASE_URL="postgres://lyrics:lyrics@127.0.0.1:${DB_PORT:-5433}/lyrics_agent?sslmode=disable"
(cd backend && go mod download && go run ./cmd/migrate && go build -o "$tools/bin/api" ./cmd/api)
empty=$(psql_local -d lyrics_agent -Atc 'SELECT NOT EXISTS (SELECT FROM songs)')
if [[ $empty == t ]]; then
  echo 'Loading guest catalog...'
  psql_local -d lyrics_agent < backend/migrations/seed.sql >/dev/null
fi
echo 'Ready. Run make agent-dev for the guest app or make agent-check for lint and tests.'
