#!/usr/bin/env bash
# Run in the Codex Cloud setup phase with the managed Docker daemon running.
set -euo pipefail
cd "$(dirname "$0")/.."
for tool in make gcc python3 docker npm curl tar sha256sum; do
  command -v "$tool" >/dev/null || { echo "Missing base tool: $tool" >&2; exit 1; }
done
python3 -c 'import sys; sys.exit(sys.version_info < (3, 11))' || {
  echo "Python 3.11+ required" >&2
  exit 1
}
docker compose version
docker info --format '{{.ServerVersion}}'

tools="$PWD/.tools"
mkdir -p "$tools/bin"
export PATH="$tools/bin:$PATH"

node_major=$(cat .node-version)
if [[ $(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || true) != "$node_major" ]]; then
  npm install --global --prefix "$tools" "node@$node_major"
fi

go_version=$(awk '$1 == "go" {print $2}' backend/go.mod)
if [[ $(go version 2>/dev/null || true) != "go version go$go_version "* ]]; then
  case "$(uname -m)" in
    x86_64) arch=amd64 ;;
    aarch64) arch=arm64 ;;
    *) echo "Unsupported Cloud architecture" >&2; exit 1 ;;
  esac
  archive="go$go_version.linux-$arch.tar.gz"
  digest=$(curl -fsSL --retry 3 'https://go.dev/dl/?mode=json&include=all' |
    python3 -c 'import json,sys
print(next(f["sha256"] for release in json.load(sys.stdin) for f in release["files"] if f["filename"] == sys.argv[1]))' "$archive")
  curl -fsSL --retry 3 "https://go.dev/dl/$archive" -o "$tools/$archive"
  echo "$digest  $tools/$archive" | sha256sum --check -
  mkdir -p "$tools/go-$go_version"
  tar -xzf "$tools/$archive" -C "$tools/go-$go_version" --strip-components=1
  for binary in go gofmt; do
    ln -sfn "../go-$go_version/bin/$binary" "$tools/bin/$binary"
  done
fi

# Copy only the CLI from each official image. No privileged installs or services.
copy_cli() (
  container=$(docker create "$1")
  trap 'docker rm -v "$container" >/dev/null' EXIT
  docker cp "$container:$2" "$tools/bin/"
)
if ! psql --version >/dev/null 2>&1; then
  copy_cli postgres:17-trixie /usr/lib/postgresql/17/bin/psql
  psql --version
fi
lint=$(sed -n '/golangci-lint-action@/,/version:/s/^ *version: v\(.*\)$/\1/p' .github/workflows/ci.yml)
if [[ "$(golangci-lint version --short 2>/dev/null || true)" != "${lint:?missing CI version}" ]]; then
  copy_cli "golangci/golangci-lint:v$lint-alpine" /usr/bin/golangci-lint
fi
if command -v chromium >/dev/null; then
  printf 'export SONGFOLIO_CHROMIUM := %s\n' "$(command -v chromium)" > "$tools/cloud.mk"
fi
make bootstrap
