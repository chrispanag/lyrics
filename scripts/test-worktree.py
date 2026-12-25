"""Verify checkout isolation without starting any containers."""
import json
from pathlib import Path
import shutil
import subprocess
import tempfile


def settings():
    with tempfile.TemporaryDirectory() as root:
        for name in ("Makefile", "docker-compose.yml"):
            shutil.copy(name, root)
        shutil.copytree("scripts", Path(root, "scripts"))
        command = ["make", "worktree-init"]
        subprocess.run(command, cwd=root, check=True)
        path = Path(root, ".worktree.local")
        data = path.read_text()
        subprocess.run(command, cwd=root, check=True)
        assert path.read_text() == data
        config = subprocess.check_output(
            ["make", "-s", "--eval", "config: ; @docker compose config --format json", "config"],
            cwd=root,
        )
        project = json.loads(config)
        ports = {service["ports"][0]["published"] for service in project["services"].values()}
        assert len(ports) == 3 and all(f":= {port}\n" in data for port in ports)
        return project["name"]


def check_agent_caches():
    # A Cloud shell can start outside the checkout with read-only home caches.
    with tempfile.TemporaryDirectory() as root:
        script = Path(root, "scripts", "agent-env.sh")
        script.parent.mkdir()
        shutil.copy("scripts/agent-env.sh", script)
        output = subprocess.check_output(
            ["bash", "-eu", "-c", '''
                source "$1"
                printf '%s\\n' "$npm_config_cache" "$PNPM_HOME" "$XDG_CACHE_HOME" "$GOMODCACHE" "$GOCACHE"
            ''', "bash", script],
            text=True,
        )
        for cache in output.splitlines():
            assert Path(cache).is_relative_to(Path(root, ".agent-tools")), cache


assert settings() != settings()
check_agent_caches()
