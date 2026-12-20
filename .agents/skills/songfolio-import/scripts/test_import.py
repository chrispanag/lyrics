"""Offline regression tests. No credentials, real catalog or corpus required."""
import hashlib
import json
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

import import_batch as batch
import release


class ImportTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.folder = Path(tmp.name)
        live = self.folder / "live"
        live.mkdir()
        self.song = dict(id="00000000-0000-0000-0000-000000000001",
                         title="Φεγγάρι", alt_title="Μήνας", updated_at="2026-01-01")
        (live / "page0.json").write_text(json.dumps(
            dict(meta=dict(offset=0, total=1), data=[self.song])))
        self.source = {i: dict(lyrics="Στίχοι") for i in range(1, 5)}
        self.rows = [
            dict(index=str(i), action=action, reason="reviewed", proposed_title="Νέο",
                 proposed_singers="Τραγουδιστής", proposed_disc=f"A-{i}", proposed_year="",
                 proposed_writers="", group_with="1", catalog_ids=self.song["id"],
                 catalog_titles=self.song["title"])
            for i, action in enumerate(["new", "bundle", "append", "hold"], 1)
        ]

    def build(self):
        batch.write_csv(self.folder / "review.csv", self.rows)
        with patch.object(batch.subprocess, "run") as run:
            batch.build(SimpleNamespace(folder=self.folder), self.source)
            self.assertIn("-dry-run", run.call_args.args[0])

    def test_decisions(self):
        self.build()
        out = self.folder / "release"
        song = json.loads((out / "songs.ndjson").read_text())
        self.assertEqual(song["genres"], ["Ρεμπέτικο"])
        self.assertEqual([r["label"] for r in song["recordings"]], ["A-1", "A-2"])
        additions = json.loads((out / "recordings.json").read_text())
        self.assertEqual([r["source"] for r in additions], [3])
        sql, = out.glob("*.sql")
        self.assertEqual(sql.stem, hashlib.sha256(sql.read_bytes()).hexdigest())
        self.assertNotIn("A-4", sql.read_text())

    def test_alternate_title(self):
        self.rows[0]["proposed_title"] = "μηνας"
        with self.assertRaisesRegex(ValueError, "existing title"):
            self.build()

    def test_unresolved(self):
        self.rows[-1]["action"] = "review"
        with self.assertRaisesRegex(ValueError, "unresolved"):
            self.build()

    def test_release_defaults_to_preflight_and_rejects_changes(self):
        digest = hashlib.sha256(b"example").hexdigest()
        sql = self.folder / (digest + ".sql")
        sql.write_bytes(b"example")
        argv = ["release.py", str(sql), "--doctl", "test"]
        with patch("sys.argv", argv), patch.object(release, "console") as console:
            release.main()
            console.assert_called_once_with(b"example", digest, False, "test")
            sql.write_bytes(b"changed")
            argv.extend(["--apply", digest])
            with patch("sys.stderr"), self.assertRaises(SystemExit):
                release.main()
            self.assertEqual(console.call_count, 1)
