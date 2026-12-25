"""Read-only checks for local development. Run from the repository root."""
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys


def probe(*args):
    # Don't download a toolchain or expose diagnostics containing connection URLs.
    env = dict(os.environ, GOTOOLCHAIN="local", COREPACK_ENABLE_NETWORK="0")
    try:
        return subprocess.check_output(
            args, env=env, stderr=subprocess.DEVNULL, text=True, timeout=8
        ).strip()
    except (OSError, subprocess.SubprocessError):
        return ""


def check(label, ready, remedy):
    if ready:
        print(f"OK    {label}")
        return 0
    print(f"FAIL  {label} — {remedy}")
    return 1


def version_tuple(version):
    return tuple(map(int, version.split(".")))


def main():
    package = json.loads(Path("web/package.json").read_text())
    node = package["engines"]["node"]
    manager = package["packageManager"]
    go = re.search(r"^go (\S+)", Path("backend/go.mod").read_text(), re.M)[1]
    workflow = Path(".github/workflows/ci.yml").read_text()
    lint = re.search(r"golangci-lint-action@.*?version: v(\S+)", workflow, re.S)[1]
    failures = check("Python 3.11+", sys.version_info >= (3, 11), "upgrade python3 for skill tests")

    version = probe("go", "version")
    installed = re.search(r"\bgo(\d+\.\d+\.\d+)\b", version)
    failures += check(f"Go >= {go}", installed and
                      version_tuple(installed[1]) >= version_tuple(go),
                      f"install Go {go} or newer and check PATH")
    failures += check("gofmt", shutil.which("gofmt"), "add the Go bin directory to PATH")
    failures += check(f"golangci-lint {lint}", probe("golangci-lint", "version", "--short") == lint,
                      f"go install github.com/golangci/golangci-lint/v2/cmd/golangci-lint@v{lint}")
    failures += check("Docker daemon", probe("docker", "info", "--format", "{{.ServerVersion}}"),
                      "start Docker and check daemon access")
    failures += check("Docker Compose", probe("docker", "compose", "version"),
                      "install the Docker Compose plugin")
    failures += check("psql", probe("psql", "--version"), "install the PostgreSQL client for make seed")
    failures += check("migrate", shutil.which("migrate"), "install the golang-migrate CLI with postgres support")

    current = probe("node", "--version")
    failures += check(f"Node {node}", current.startswith("v" + node.split(".")[0] + "."),
                      f"found {current or 'no Node'}, use .node-version")
    failures += check(manager, probe("pnpm", "--version") == manager.split("@")[1],
                      f"npm install -g {manager}")
    bins = Path("web/node_modules/.bin")
    tools = ("next", "vitest", "playwright", "tsc", "biome")
    failures += check("web dependencies", all((bins / name).is_file() for name in tools),
                      "cd web && pnpm install --frozen-lockfile")
    if browser := os.getenv("SONGFOLIO_CHROMIUM"):
        failures += check("Cloud Chromium", probe(browser, "--version"), "check SONGFOLIO_CHROMIUM")
        return int(failures > 0)

    # CI installs only the headless shell. Full Chromium alone has a different path.
    plan = probe(str(bins / "playwright"), "install", "--dry-run", "--only-shell", "chromium")
    locations = re.findall(r"Install location:\s*(.+)", plan, re.I)
    failures += check("Playwright Chromium headless shell",
                      any("headless" in path and Path(path).is_dir() for path in locations),
                      "cd web && pnpm exec playwright install --with-deps --only-shell chromium")
    return int(failures > 0)


if __name__ == "__main__":
    sys.exit(main())
