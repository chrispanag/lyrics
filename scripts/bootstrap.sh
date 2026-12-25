#!/usr/bin/env bash
set -euo pipefail

for tool in go gofmt python3 node npm docker psql; do
  command -v "$tool" >/dev/null || { echo "Missing $tool. See make doctor." >&2; exit 1; }
done
node -e 'if (process.versions.node.split(".")[0] !== process.argv[1]) process.exit(1)' "$(cat .node-version)" ||
  { echo "Use Node $(cat .node-version) before bootstrapping." >&2; exit 1; }
docker compose version
docker info --format '{{.ServerVersion}}'

export GOBIN="$PWD/.tools/bin"
mkdir -p "$GOBIN"
manager=$(node -p 'require("./web/package.json").packageManager')
if [[ "$(pnpm --version 2>/dev/null || true)" != "${manager#pnpm@}" ]]; then
  npm install --prefix .tools --global "$manager"
fi
lint=$(sed -n '/golangci-lint-action@/,/version:/s/^ *version: v\(.*\)$/\1/p' .github/workflows/ci.yml)
(
  cd backend
  go mod download
  if [[ "$(golangci-lint version --short 2>/dev/null || true)" != "${lint:?missing CI version}" ]]; then
    go install "github.com/golangci/golangci-lint/v2/cmd/golangci-lint@v$lint"
  fi
  migrate=$(go list -m -f '{{.Version}}' github.com/golang-migrate/migrate/v4)
  go install -tags postgres "github.com/golang-migrate/migrate/v4/cmd/migrate@$migrate"
)
(
  cd web
  pnpm install --frozen-lockfile
  if [[ -z "${SONGFOLIO_CHROMIUM:-}" ]]; then
    pnpm exec playwright install --only-shell chromium
  fi
)
python3 scripts/worktree.py
