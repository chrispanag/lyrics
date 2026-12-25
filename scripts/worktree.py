"""Allocate a Compose project and loopback ports once per checkout."""
import secrets
import socket
from contextlib import ExitStack
from pathlib import Path

config = Path(".worktree.local")
if not config.exists():
    with ExitStack() as stack:
        ports = []
        for _ in range(4):
            sock = stack.enter_context(socket.socket())
            sock.bind(("127.0.0.1", 0))
            ports.append(sock.getsockname()[1])
        db, api, web, demo = ports
        with config.open("x") as out:
            out.write(f"""export COMPOSE_PROJECT_NAME := lyrics-{secrets.token_hex(6)}
export DB_PORT := {db}
export API_PORT := {api}
export WEB_PORT := {web}
DEMO_PORT := {demo}
export DATABASE_URL := postgres://lyrics:lyrics@localhost:{db}/lyrics?sslmode=disable
export TEST_DATABASE_URL := $(DATABASE_URL)
export PORT := {api}
export CORS_ORIGINS := http://localhost:{web}
web mobile e2e up-all: export API_ORIGIN := http://localhost:{api}
web e2e up-all: export NEXT_PUBLIC_API_BASE_URL := http://localhost:{api}
""")
print("Worktree settings in", config)
