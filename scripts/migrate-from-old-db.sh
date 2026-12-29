#!/usr/bin/env bash

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

: "${OLD_DATABASE_URL:?set OLD_DATABASE_URL to the source database connection string}"
: "${DATABASE_URL:?set DATABASE_URL to the target database connection string}"

OUT="${OUT:-songs.ndjson}"
[[ "$OUT" == /* ]] || OUT="$PWD/$OUT"

DRY_RUN=()
[[ "${1:-}" == "--dry-run" ]] && DRY_RUN=(-dry-run)

echo "==> exporting from the old database"
psql "$OLD_DATABASE_URL" -v ON_ERROR_STOP=1 -At -f scripts/export-old-db.sql > "$OUT"
echo "    $(wc -l < "$OUT" | tr -d ' ') songs written to $OUT"

echo "==> loading into the target database"
cd backend
go run ./cmd/import-songs -database-url "$DATABASE_URL" -file "$OUT" ${DRY_RUN[@]+"${DRY_RUN[@]}"}
