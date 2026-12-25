"""Choose local checks from both sides of moves, including uncommitted edits."""
import subprocess
import sys


def git(*args):
    return subprocess.check_output(["git", *args])


base = git("merge-base", "HEAD", sys.argv[1]).strip()
paths = git("diff", "--name-only", "--no-renames", "-z", base)
paths += git("ls-files", "-z", "--others", "--exclude-standard")
checks = set()
for path in paths.split(b"\0"):
    if not path:
        continue
    if path.startswith((b".agents/", b".claude/")):
        checks.add("test-skills")
    elif path.endswith(b".md"):
        continue
    elif path.startswith(b"backend/"):
        checks.add("check-backend")
    elif path.startswith(b"web/"):
        checks.add("check-web")
    else:
        checks.update(["check-backend", "check-web", "test-skills"])
if checks:
    subprocess.run(["make", *sorted(checks)], check=True)
else:
    print("No application or skill changes.")
