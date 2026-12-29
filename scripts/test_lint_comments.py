import unittest
from pathlib import Path

from lint_comments import comments


class CommentTests(unittest.TestCase):
    def test_reject_comments(self):
        for name, source in {
            "x.go": "package x\nvar x = 1 // explanation",
            "x.ts": "/* note */ const x = 1",
            "x.tsx": "const x = <div>{/* note */}</div>",
            "x.mjs": "// biome-ignore lint/security/noGlobalEval",
            "x.css": "a { color: red; /* note */ }",
            "x.sql": "SELECT 1; -- note",
            "schema.sql": "COMMENT ON TABLE songs IS 'note';",
            "x.py": 'def f():\n    """note"""\n    pass',
            "x.sh": "echo x # note",
            "x.yml": "run: |\n  echo x # note",
            "x.jsonc": '{"x": 1 // note\n}',
            "Makefile": "build: # note",
            "Dockerfile": "# note\nFROM scratch",
            "x.html": "<!-- note -->",
            ".env.example": "X=y # note",
        }.items():
            with self.subTest(name=name):
                self.assertTrue(list(comments(Path(name), source.encode())))

    def test_allow_literals(self):
        for name, source in {
            "x.ts": 'const url = "https://example.com/#test"',
            "x.tsx": 'const x = <span>{"//"}</span>',
            "x.sql": "SELECT '--';",
            "x.sh": 'echo "${x#prefix}"',
            "x.py": 'x = "# data"',
            "x.css": '@source not "../**/*.test.{ts,tsx}"; a { content: "/*"; }',
        }.items():
            with self.subTest(name=name):
                self.assertFalse(list(comments(Path(name), source.encode())))
