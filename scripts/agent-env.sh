# Source from Bash for direct Go, pnpm and Make commands after agent-setup.
agent_root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
export PATH="$agent_root/.agent-tools/go/bin:$agent_root/.agent-tools/bin:$agent_root/.agent-tools/node_modules/.bin:$PATH"
export AGENT_CHROMIUM="${AGENT_CHROMIUM:-$(command -v chromium || true)}"
export NEXT_TELEMETRY_DISABLED=1 STORYBOOK_DISABLE_TELEMETRY=1
unset agent_root
