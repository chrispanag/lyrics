import os
import re
import subprocess
import sys
from functools import cache
from pathlib import Path

from tree_sitter_language_pack import get_parser

LANGUAGES = {
    "storybook.lock": "javascript",
    "Makefile": "make",
    "Dockerfile": "dockerfile",
    "go.mod": "gomod",
    ".go": "go", ".tsx": "tsx", ".ts": "typescript", ".mts": "typescript",
    ".cts": "typescript", ".js": "javascript", ".jsx": "javascript",
    ".mjs": "javascript", ".cjs": "javascript", ".jsonc": "javascript",
    ".json": "json", ".css": "css", ".html": "html", ".svg": "html",
    ".py": "python", ".sh": "bash", ".bash": "bash", ".sql": "sql",
    ".yml": "yaml", ".yaml": "yaml", ".toml": "toml",
}
DIRECTIVES = {
    "backend/migrations/embed.go": b"//go:embed *.sql",
    "scripts/deploy-do.sh": b"#!/usr/bin/env bash",
    "scripts/agent-setup.sh": b"#!/usr/bin/env bash",
    "scripts/bootstrap.sh": b"#!/usr/bin/env bash",
    "scripts/migrate-from-old-db.sh": b"#!/usr/bin/env bash",
}


@cache
def parser(language):
    return get_parser(language)


def comments(path, data):
    if path.name in {".dockerignore", ".gitignore"}:
        for match in re.finditer(rb"(?m)^[ \t]*#.*", data):
            yield match.span()
        return
    if path.name.startswith(".env"):
        yield from scan("bash", data)
        return
    lang = LANGUAGES.get(path.name, LANGUAGES.get(path.suffix))
    if not lang:
        return
    if lang == "sql":
        for match in re.finditer(rb"(?im)^[ \t]*COMMENT\s+ON\b", data):
            yield match.span()
    if lang != "python" and not any(marker in data for marker in (b"#", b"//", b"/*", b"--")):
        return
    for start, end in scan(lang, data):
        if data[start:end] == DIRECTIVES.get(str(path)) and (lang == "go" or start == 0):
            continue
        if lang == "gomod" and data[start:end] == b"// indirect":
            line = data[data.rfind(b"\n", 0, start) + 1:start]
            if re.fullmatch(rb"\s*\S+\s+v\S+\s+", line):
                continue
        yield start, end


def scan(lang, data):
    if lang == "css":
        tokens = rb""""(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|(/\*.*?(?:\*/|$))"""
        for match in re.finditer(tokens, data, re.DOTALL):
            if match[1]:
                yield match.span()
        return
    root = parser(lang).parse(data).root_node
    stack = [root]
    while stack:
        node = stack.pop()
        if node.type in {"comment", "js_comment", "marginalia", "hash_bang_line"}:
            yield node.start_byte, node.end_byte
        elif (
            lang == "python"
            and node.type == "expression_statement"
            and node.named_child_count
            and node.named_children[0].type == "string"
        ):
            yield node.start_byte, node.end_byte
        elif lang == "go" and node.type == "raw_string_literal" and re.search(
            rb"(?i)^[`\s]*(select|with|insert|update|delete|create|alter|drop)\b", node.text
        ) and (b"--" in node.text or b"/*" in node.text):
            for start, end in scan("sql", node.text[1:-1]):
                yield node.start_byte + 1 + start, node.start_byte + 1 + end
        elif lang == "yaml" and node.type == "block_scalar":
            pair = node.parent.parent
            key = pair.child_by_field_name("key") if pair else None
            if not key or key.text != b"run":
                continue
            for start, end in scan("bash", node.text[1:]):
                yield node.start_byte + 1 + start, node.start_byte + 1 + end
        else:
            stack.extend(reversed(node.named_children))


def paths():
    files = subprocess.check_output(["git", "ls-files", "-co", "--exclude-standard", "-z"])
    for name in os.fsdecode(files).split("\0"):
        path = Path(name)
        if path.is_file() and not path.is_symlink():
            yield path


def main():
    failed = False
    for path in paths():
        data = path.read_bytes()
        for start, _ in comments(path, data):
            line = data.count(b"\n", 0, start) + 1
            print(f"{path}:{line}: comments are forbidden")
            failed = True
    sys.exit(failed)


if __name__ == "__main__":
    main()
