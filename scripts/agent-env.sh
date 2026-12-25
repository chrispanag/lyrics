# Source from Bash for direct Go, pnpm and Make commands after agent-setup.
agent_root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
export PATH="$agent_root/.agent-tools/go/bin:$agent_root/.agent-tools/bin:$agent_root/.agent-tools/node_modules/.bin:$PATH"
# Cloud shells can write to the checkout even when home caches are read-only.
agent_cache="$agent_root/.agent-tools/cache"
export npm_config_cache="$agent_cache/npm"
export PNPM_HOME="$agent_cache/pnpm"
export XDG_CACHE_HOME="$agent_cache/xdg"
export GOMODCACHE="$agent_cache/go-mod"
export GOCACHE="$agent_cache/go-build"
unset agent_cache
export AGENT_CHROMIUM="${AGENT_CHROMIUM:-$(command -v chromium || true)}"
export NEXT_TELEMETRY_DISABLED=1 STORYBOOK_DISABLE_TELEMETRY=1
unset agent_root
