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


assert settings() != settings()
