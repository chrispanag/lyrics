"""Protect the App Router shell and the offline reader's versioned asset set."""
import re
import subprocess
import sys
from pathlib import Path


def git(*args):
    return subprocess.check_output(["git", *args], text=True).strip()


def version(worker):
    match = re.search(r"const version = `\$\{prefix\}(\d+)`", worker)
    if not match:
        sys.exit("Expected a numeric reader version in web/public/sw.js")
    return int(match[1])


for path in Path("web/src/app").rglob("loading.*"):
    if path.suffix in {".js", ".jsx", ".ts", ".tsx"}:
        sys.exit(f"{path} adds a Suspense boundary above pages. See web/src/AGENTS.md.")

base = git("merge-base", "HEAD", sys.argv[1])
worker = Path("web/public/sw.js")
previous = git("show", f"{base}:{worker}")
changed = git("diff", "--name-only", "--no-renames", base, "--", "web/public").splitlines()
reader_changed = any(p.startswith("web/public/offline.") or p == "web/public/list-cache.js" for p in changed)
if reader_changed and version(worker.read_text()) <= version(previous):
    sys.exit("Offline reader assets changed. Increase the reader version in web/public/sw.js.")
