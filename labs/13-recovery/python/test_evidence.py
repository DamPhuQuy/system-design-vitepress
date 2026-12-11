"""Counterexamples for Chapter 13.9. All writes use disposable fixtures."""
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from repair_drill import (setup, build_manifest, digest, apply_manifest, expected_rows,
                          row_state, validate_manifest)


class Evidence(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        path = Path(directory.name)/"test.sqlite"
        setup(path)
        self.db = sqlite3.connect(path)
        self.addCleanup(self.db.close)

    def test_optimized_run_really_commits(self):
        script = Path(__file__).with_name("repair_drill.py")
        with tempfile.TemporaryDirectory() as tmp:
            target = Path(tmp)/"out"
            subprocess.run([sys.executable, "-O", str(script), "--out", str(target)],
                           check=True, capture_output=True, text=True, timeout=30)
            db = sqlite3.connect(target/"recovery.sqlite")
            try:
                self.assertEqual(db.execute("SELECT count(*) FROM repair_journal").fetchone()[0], 1)
                self.assertEqual(row_state(db, "seat-1")["owner"], "Alice")
                self.assertEqual(row_state(db, "seat-2")["owner"], "Bob")
            finally:
                db.close()

    def test_missing_source_is_not_a_delete(self):
        self.db.execute("DELETE FROM business_events WHERE seat_id='seat-3'")
        with self.assertRaisesRegex(ValueError, "missing source"):
            build_manifest(self.db, "partial")
        self.assertEqual(row_state(self.db, "seat-3")["owner"], "Dana")

    def test_even_a_rehashed_delete_requires_separate_authority(self):
        m = build_manifest(self.db, "edit")
        m["changes"][0].update(after=None, after_hash=digest(None))
        m["manifest_hash"] = digest({k:v for k,v in m.items() if k != "manifest_hash"})
        with self.assertRaisesRegex(ValueError, "deletion"):
            validate_manifest(m)

    def test_shared_false_history_can_pass(self):
        # This fixed receipt stands in for evidence held by another party.
        receipt = ("seat-1", 7, "Alice")
        wrong = dict(event_id="evt-001", seat_id="seat-1", revision=7,
                     owner="Mallory", status="active")
        self.db.execute("UPDATE business_events SET owner=?, payload_hash=? WHERE event_id=?",
                        (wrong["owner"], digest(wrong), wrong["event_id"]))
        self.db.commit()
        apply_manifest(self.db, build_manifest(self.db, "shared-error"))
        for key, expected in expected_rows(self.db).items():
            self.assertEqual(row_state(self.db, key), expected)
        state = row_state(self.db, receipt[0])
        self.assertNotEqual((receipt[0], state["revision"], state["owner"]), receipt)

    def test_changed_second_key_rolls_back_first_write(self):
        m = build_manifest(self.db, "drift")
        before = row_state(self.db, "seat-1")
        self.db.execute("INSERT INTO seats VALUES ('seat-2','NewOwner',5,'active')")
        self.db.commit()
        with self.assertRaisesRegex(ValueError, "preimage changed"):
            apply_manifest(self.db, m)
        self.assertEqual(row_state(self.db, "seat-1"), before)
        self.assertEqual(row_state(self.db, "seat-2")["owner"], "NewOwner")
        self.assertEqual(self.db.execute("SELECT count(*) FROM repair_journal").fetchone()[0], 0)


if __name__ == "__main__":
    unittest.main()

