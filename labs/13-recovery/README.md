# Selective recovery drill

Run from the repository root with Python 3.11 or later:

```sh
python3 13-recovery/repair_drill.py --out my-recovery
```

The command uses only the Python standard library and creates a new output directory (or uses an empty one). It constructs a damaged SQLite projection, preserves an event-history table in a separate, isolated SQLite snapshot, produces a keyed repair manifest, and exercises the operator’s review/apply/recovery path.

Expected result begins:

```text
PASS: selective repair, rollback, replay, and validation; evidence: my-recovery
changed=seat-1,seat-2; preserved=seat-3; external effects replayed=0
```

Inspect `repair-manifest-approved.json`, `repair-result.json`, `evidence.sqlite`, and `recovery.sqlite`. The case contains one wrong owner at the expected revision, one missing row, and a later valid change that must survive. The drill rejects a changed manifest and a changed preimage; the latter aborts the entire transaction. It then injects a pre-commit failure, retries after rollback, simulates losing the successful response and replaying the same repair ID, and compares every repaired key/value/revision with a replay of the event-history table. It checks that the simulated receipt remains marked sent. No email sender or external delivery ledger participates.

The fixture uses local SHA-256 hashes and read-only file permissions to make accidental evidence changes visible. Those controls do not make a local file immutable against its owner. A real incident needs separately controlled, append-only or WORM evidence storage, authenticated source records, scoped access, and a named custodian. The event history and projection in this fixture are copied from the same SQLite file, so the main repair cannot establish whether both were corrupted together. A production recovery claim needs source evidence from a separately controlled failure domain, with provenance that the incident operator cannot silently rewrite. The fixture is not production repair software.

## Challenge the evidence

Run `python3 13-recovery/test_evidence.py`. Predict what happens when an existing seat has no source record. This fixture refuses to infer a deletion. Even a rehashed proposed deletion requires a separate process. A changed second key must roll back the first edit. The last idea to test is a shared error. Give both the history and the projection the same wrong owner and recompute the local hash. Replay agrees, yet a separately specified receipt disagrees. A passing test here means the experiment detected that blind spot. The hard-coded receipt represents evidence a real operator would need to obtain independently.

A source and target can also both omit a seat. No join of those tables alone can count it. Establish the eligible population from an independently retained inventory and preserve unresolved cases.

One regression test runs Python with `-O`, reopens the output database and checks both owners and the journal. Python can remove `assert` statements under optimization. If a write lives inside one, the write can disappear along with its check. The drill performs the write explicitly and validates the outcome in both modes.
