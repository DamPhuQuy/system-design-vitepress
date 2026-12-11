#!/usr/bin/env python3
"""Offline selective-repair exercise. Uses only the Python standard library."""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import sqlite3
import tempfile
from pathlib import Path


def canonical(value: object) -> bytes:
    return json.dumps(value, sort_keys=True, separators=(",", ":")).encode()


def digest(value: object) -> str:
    return hashlib.sha256(canonical(value)).hexdigest()


def row_state(db: sqlite3.Connection, key: str):
    row = db.execute(
        "SELECT owner, revision, status FROM seats WHERE seat_id=?", (key,)
    ).fetchone()
    return None if row is None else {"owner": row[0], "revision": row[1], "status": row[2]}


def record(db: sqlite3.Connection, key: str, state: dict | None):
    if state is None:
        db.execute("DELETE FROM seats WHERE seat_id=?", (key,))
    else:
        db.execute(
            "INSERT INTO seats(seat_id,owner,revision,status) VALUES(?,?,?,?) "
            "ON CONFLICT(seat_id) DO UPDATE SET owner=excluded.owner, "
            "revision=excluded.revision,status=excluded.status",
            (key, state["owner"], state["revision"], state["status"]),
        )


def setup(path: Path):
    db = sqlite3.connect(path)
    db.executescript("""
        PRAGMA foreign_keys=ON;
        CREATE TABLE seats(
          seat_id TEXT PRIMARY KEY, owner TEXT NOT NULL,
          revision INTEGER NOT NULL, status TEXT NOT NULL);
        CREATE TABLE business_events(
          event_id TEXT PRIMARY KEY, seat_id TEXT NOT NULL, revision INTEGER NOT NULL,
          owner TEXT NOT NULL, status TEXT NOT NULL, payload_hash TEXT NOT NULL);
        CREATE TABLE repair_journal(
          repair_id TEXT PRIMARY KEY, manifest_hash TEXT NOT NULL,
          committed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
        CREATE TABLE external_effects(
          effect_id TEXT PRIMARY KEY, kind TEXT NOT NULL, state TEXT NOT NULL);
        CREATE TABLE effect_reconciliation(
          repair_id TEXT NOT NULL, effect_id TEXT NOT NULL, disposition TEXT NOT NULL,
          PRIMARY KEY(repair_id,effect_id));
    """)
    events = [
        ("evt-001", "seat-1", 7, "Alice", "active"),
        ("evt-002", "seat-2", 4, "Bob", "active"),
        ("evt-003", "seat-3", 9, "Carol", "active"),
        ("evt-004", "seat-3", 11, "Dana", "active"),
        ("evt-005", "seat-3", 12, "Dana", "active"),
    ]
    for event_id, seat_id, revision, owner, status in events:
        body = {"event_id": event_id, "seat_id": seat_id, "revision": revision,
                "owner": owner, "status": status}
        db.execute("INSERT INTO business_events VALUES(?,?,?,?,?,?)",
                   (event_id, seat_id, revision, owner, status, digest(body)))
    # One bad owner at the same revision, one lost row, and one later valid write.
    record(db, "seat-1", {"owner": "Mallory", "revision": 7, "status": "active"})
    record(db, "seat-3", {"owner": "Dana", "revision": 12, "status": "active"})
    db.execute("INSERT INTO external_effects VALUES('receipt-1','email','sent')")
    db.commit()
    db.close()


def expected_rows(db):
    latest = {}
    for event_id, seat_id, rev, owner, status, payload_hash in db.execute(
        "SELECT event_id,seat_id,revision,owner,status,payload_hash "
        "FROM business_events ORDER BY seat_id,revision,event_id"
    ):
        body = {"event_id": event_id, "seat_id": seat_id, "revision": rev,
                "owner": owner, "status": status}
        if digest(body) != payload_hash:
            raise ValueError(f"event payload hash mismatch: {event_id}")
        prior = latest.get(seat_id)
        if prior and prior["revision"] == rev and prior != {
            "owner": owner, "revision": rev, "status": status
        }:
            raise ValueError(f"conflicting business history at {seat_id} revision {rev}")
        if prior is None or rev > prior["revision"]:
            latest[seat_id] = {"owner": owner, "revision": rev, "status": status}
    return latest


def build_manifest(db, repair_id):
    expected = expected_rows(db)
    keys = sorted(set(expected) | {r[0] for r in db.execute("SELECT seat_id FROM seats")})
    changes = []
    for key in keys:
        before = row_state(db, key)
        after = expected.get(key)
        if before is not None and after is None:
            raise ValueError(f"missing source for existing row {key}; quarantine for review")
        if before == after:
            continue
        if before and after and before["revision"] > after["revision"]:
            raise ValueError(f"refusing stale source for newer target row {key}")
        changes.append({"key": key, "before": before, "before_hash": digest(before),
                        "after": after, "after_hash": digest(after),
                        "reason": "replay of verified business event history"})
    body = {"repair_id": repair_id, "source": "business_events snapshot sha256",
            "changes": changes}
    return {**body, "manifest_hash": digest(body)}


def validate_manifest(manifest):
    body = {k: v for k, v in manifest.items() if k != "manifest_hash"}
    if digest(body) != manifest.get("manifest_hash"):
        raise ValueError("manifest hash mismatch")
    for change in manifest["changes"]:
        if change["after"] is None:
            raise ValueError("deletion requires separate evidence and approval")
        if digest(change["before"]) != change["before_hash"]:
            raise ValueError("preimage hash mismatch")
        if digest(change["after"]) != change["after_hash"]:
            raise ValueError("postimage hash mismatch")


def apply_manifest(db, manifest, *, fail_before_commit=False):
    validate_manifest(manifest)
    prior = db.execute("SELECT manifest_hash FROM repair_journal WHERE repair_id=?",
                       (manifest["repair_id"],)).fetchone()
    if prior:
        if prior[0] != manifest["manifest_hash"]:
            raise ValueError("repair ID already used for another manifest")
        return "already-committed"
    db.execute("BEGIN IMMEDIATE")
    try:
        for change in manifest["changes"]:
            current = row_state(db, change["key"])
            if current != change["before"] or digest(current) != change["before_hash"]:
                raise ValueError(f"preimage changed since review: {change['key']}")
            record(db, change["key"], change["after"])
        if fail_before_commit:
            raise RuntimeError("simulated process failure before commit")
        db.execute("INSERT INTO repair_journal(repair_id,manifest_hash) VALUES(?,?)",
                   (manifest["repair_id"], manifest["manifest_hash"]))
        db.commit()
        return "committed"
    except Exception:
        db.rollback()
        raise


def write_json(path: Path, value):
    path.write_bytes(json.dumps(value, indent=2, sort_keys=True).encode() + b"\n")
    # Evidence is made read-only as a local safeguard; hashes detect alteration.
    path.chmod(0o444)


def require(condition, message):
    # Unlike a Python assert, this check still runs under python -O.
    if not condition:
        raise AssertionError(message)


def run(out: Path):
    if out.exists() and any(out.iterdir()):
        raise SystemExit(f"output directory is not empty: {out}")
    out.mkdir(parents=True, exist_ok=True)
    dbpath = out / "recovery.sqlite"
    setup(dbpath)
    db = sqlite3.connect(dbpath)

    # Preserve a read-only source copy and record it before preparing changes.
    source_path = out / "evidence.sqlite"
    db.execute("PRAGMA wal_checkpoint(FULL)")
    db.close()
    source_path.write_bytes(dbpath.read_bytes())
    source_path.chmod(0o444)
    source_hash = hashlib.sha256(source_path.read_bytes()).hexdigest()
    db = sqlite3.connect(dbpath)

    before = {key: row_state(db, key) for key in ("seat-1", "seat-2", "seat-3")}
    manifest = build_manifest(db, "repair-2026-001")
    manifest["source_file_sha256"] = source_hash
    # Re-hash after adding provenance field.
    manifest["manifest_hash"] = digest({k: v for k, v in manifest.items()
                                        if k != "manifest_hash"})
    write_json(out / "repair-manifest.json", manifest)

    # Negative case: altered desired result must fail hash validation.
    tampered = json.loads(json.dumps(manifest))
    tampered["changes"][0]["after"]["owner"] = "Mallory"
    try:
        validate_manifest(tampered)
        raise AssertionError("tampered manifest accepted")
    except ValueError as exc:
        require("hash mismatch" in str(exc), 'failed check: "hash mismatch" in str(exc)')

    # Negative case: concurrent change after review aborts the whole transaction.
    drift = manifest["changes"][0]["key"]
    drift_state = row_state(db, drift)
    record(db, drift, {"owner": "ConcurrentEdit", "revision": drift_state["revision"],
                       "status": drift_state["status"]})
    db.commit()
    try:
        apply_manifest(db, manifest)
        raise AssertionError("concurrent preimage change was overwritten")
    except ValueError as exc:
        require("preimage changed" in str(exc), 'failed check: "preimage changed" in str(exc)')
    # Whole batch rolled back: another candidate remains unrepaired.
    require(row_state(db, "seat-2") == before["seat-2"], 'failed check: row_state(db, "seat-2") == before["seat-2"]')

    # Re-read and approve current preimages after investigating the concurrent edit.
    record(db, drift, drift_state)
    db.commit()
    manifest = build_manifest(db, "repair-2026-002")
    manifest["source_file_sha256"] = source_hash
    manifest["manifest_hash"] = digest({k: v for k, v in manifest.items()
                                        if k != "manifest_hash"})
    write_json(out / "repair-manifest-approved.json", manifest)

    # A crash before commit must leave no partial change. Then apply, lose the reply,
    # and replay safely with the same repair ID and manifest.
    try:
        apply_manifest(db, manifest, fail_before_commit=True)
        raise AssertionError("simulated failure did not occur")
    except RuntimeError as exc:
        require("simulated process failure" in str(exc), 'failed check: "simulated process failure" in str(exc)')
    require(row_state(db, "seat-1") == before["seat-1"], 'failed check: row_state(db, "seat-1") == before["seat-1"]')
    require(row_state(db, "seat-2") == before["seat-2"], 'failed check: row_state(db, "seat-2") == before["seat-2"]')
    outcome = apply_manifest(db, manifest)
    require(outcome == "committed", "repair failed to commit")
    after_commit = {key: row_state(db, key) for key in ("seat-1", "seat-2", "seat-3")}
    replay = apply_manifest(db, manifest)
    require(replay == "already-committed", "replay did not find the original commit")
    require({key: row_state(db, key) for key in after_commit} == after_commit, 'failed check: {key: row_state(db, key) for key in after_commit} == after_commit')

    # Reopen the preserved copy. Its provenance still overlaps the target.
    if hashlib.sha256(source_path.read_bytes()).hexdigest() != source_hash:
        raise ValueError("preserved evidence changed")
    source = sqlite3.connect(source_path.resolve().as_uri()+"?mode=ro", uri=True)
    try:
        expected = expected_rows(source)
    finally:
        source.close()
    actual = {r[0]: {"owner": r[1], "revision": r[2], "status": r[3]}
              for r in db.execute("SELECT seat_id,owner,revision,status FROM seats")}
    require(actual == expected, 'failed check: actual == expected')
    require(after_commit["seat-3"] == before["seat-3"], 'failed check: after_commit["seat-3"] == before["seat-3"]')
    require(db.execute("SELECT state FROM external_effects WHERE effect_id='receipt-1'").fetchone()[0] == "sent", 'failed check: db.execute("SELECT state FROM external_effects WHERE effect_id=\'receipt-1\'").fetchone()[0] == "sent"')
    require(db.execute("SELECT COUNT(*) FROM effect_reconciliation").fetchone()[0] == 0, 'failed check: db.execute("SELECT COUNT(*) FROM effect_reconciliation").fetchone()[0] == 0')
    report = {
        "repair_id": manifest["repair_id"],
        "source_evidence_sha256": source_hash,
        "manifest_sha256": manifest["manifest_hash"],
        "changed_keys": [c["key"] for c in manifest["changes"]],
        "preserved_newer_key": "seat-3",
        "before": before,
        "after": after_commit,
        "external_effects_replayed": False,
        "negative_cases": ["tampered manifest rejected", "changed preimage aborted all writes"],
        "failure_cases": ["pre-commit failure rolled back", "lost reply replay was idempotent"],
        "validation": "full key/value/revision comparison against event replay passed",
        "limitations": ["local hashes and read-only mode are tamper-evident safeguards, not WORM storage",
                        "history and projection share provenance; fixture has one SQLite writer; no production authorization or source signature"]
    }
    write_json(out / "repair-result.json", report)
    db.close()
    print(f"PASS: selective repair, rollback, replay, and validation; evidence: {out}")
    print(f"changed={','.join(report['changed_keys'])}; preserved=seat-3; external effects replayed=0")


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--out", type=Path, default=Path("recovery-drill-output"),
                   help="new or empty output directory (default: recovery-drill-output)")
    args = p.parse_args()
    run(args.out)


if __name__ == "__main__":
    main()
