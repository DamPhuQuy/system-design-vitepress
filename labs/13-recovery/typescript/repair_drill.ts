/** Offline selective-repair exercise using Node built-in sqlite & crypto. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

export interface SeatState {
  owner: string;
  revision: number;
  status: string;
}

export interface Change {
  key: string;
  before: SeatState | null;
  before_hash: string;
  after: SeatState | null;
  after_hash: string;
  reason: string;
}

export interface Manifest {
  repair_id: string;
  source: string;
  changes: Change[];
  source_file_sha256?: string;
  manifest_hash: string;
}

function sortDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortDeep);
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(value as Record<string, unknown>).sort()) {
      out[k] = sortDeep((value as Record<string, unknown>)[k]);
    }
    return out;
  }
  return value;
}

export function canonical(value: unknown): Buffer {
  return Buffer.from(JSON.stringify(sortDeep(value)), "utf8");
}

export function digest(value: unknown): string {
  return createHash("sha256").update(canonical(value)).digest("hex");
}

export function rowState(db: DatabaseSync, key: string): SeatState | null {
  const row = db
    .prepare("SELECT owner, revision, status FROM seats WHERE seat_id=?")
    .get(key) as SeatState | undefined;
  return row ? { owner: row.owner, revision: Number(row.revision), status: row.status } : null;
}

export function record(db: DatabaseSync, key: string, state: SeatState | null): void {
  if (state === null) {
    db.prepare("DELETE FROM seats WHERE seat_id=?").run(key);
  } else {
    db.prepare(
      `INSERT INTO seats(seat_id,owner,revision,status) VALUES(?,?,?,?)
       ON CONFLICT(seat_id) DO UPDATE SET owner=excluded.owner,
       revision=excluded.revision,status=excluded.status`,
    ).run(key, state.owner, state.revision, state.status);
  }
}

export function setup(dbPath: string): void {
  const db = new DatabaseSync(dbPath);
  try {
    db.exec(`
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
    `);
    const events: Array<[string, string, number, string, string]> = [
      ["evt-001", "seat-1", 7, "Alice", "active"],
      ["evt-002", "seat-2", 4, "Bob", "active"],
      ["evt-003", "seat-3", 9, "Carol", "active"],
      ["evt-004", "seat-3", 11, "Dana", "active"],
      ["evt-005", "seat-3", 12, "Dana", "active"],
    ];
    db.exec("BEGIN");
    const ins = db.prepare("INSERT INTO business_events VALUES(?,?,?,?,?,?)");
    for (const [event_id, seat_id, revision, owner, status] of events) {
      const body = { event_id, seat_id, revision, owner, status };
      ins.run(event_id, seat_id, revision, owner, status, digest(body));
    }
    record(db, "seat-1", { owner: "Mallory", revision: 7, status: "active" });
    record(db, "seat-3", { owner: "Dana", revision: 12, status: "active" });
    db.exec("INSERT INTO external_effects VALUES('receipt-1','email','sent')");
    db.exec("COMMIT");
  } finally {
    db.close();
  }
}

export function expectedRows(db: DatabaseSync): Record<string, SeatState> {
  const latest: Record<string, SeatState> = {};
  const rows = db
    .prepare(
      `SELECT event_id,seat_id,revision,owner,status,payload_hash
       FROM business_events ORDER BY seat_id,revision,event_id`,
    )
    .all() as Array<{
    event_id: string;
    seat_id: string;
    revision: number;
    owner: string;
    status: string;
    payload_hash: string;
  }>;
  for (const r of rows) {
    const rev = Number(r.revision);
    const body = { event_id: r.event_id, seat_id: r.seat_id, revision: rev, owner: r.owner, status: r.status };
    if (digest(body) !== r.payload_hash) {
      throw new Error(`event payload hash mismatch: ${r.event_id}`);
    }
    const cur: SeatState = { owner: r.owner, revision: rev, status: r.status };
    const prior = latest[r.seat_id];
    if (
      prior &&
      prior.revision === rev &&
      (prior.owner !== cur.owner || prior.status !== cur.status)
    ) {
      throw new Error(`conflicting business history at ${r.seat_id} revision ${rev}`);
    }
    if (!prior || rev > prior.revision) {
      latest[r.seat_id] = cur;
    }
  }
  return latest;
}

export function buildManifest(db: DatabaseSync, repairId: string): Manifest {
  const expected = expectedRows(db);
  const seatRows = db.prepare("SELECT seat_id FROM seats").all() as Array<{ seat_id: string }>;
  const keySet = new Set([...Object.keys(expected), ...seatRows.map((r) => r.seat_id)]);
  const keys = [...keySet].sort();
  const changes: Change[] = [];
  for (const key of keys) {
    const before = rowState(db, key);
    const after = expected[key] ?? null;
    if (before !== null && after === null) {
      throw new Error(`missing source for existing row ${key}; quarantine for review`);
    }
    if (
      before &&
      after &&
      before.owner === after.owner &&
      before.revision === after.revision &&
      before.status === after.status
    ) {
      continue;
    }
    if (before && after && before.revision > after.revision) {
      throw new Error(`refusing stale source for newer target row ${key}`);
    }
    changes.push({
      key,
      before,
      before_hash: digest(before),
      after,
      after_hash: digest(after),
      reason: "replay of verified business event history",
    });
  }
  const body = { repair_id: repairId, source: "business_events snapshot sha256", changes };
  return { ...body, manifest_hash: digest(body) };
}

export function validateManifest(manifest: Manifest): void {
  const { manifest_hash, ...body } = manifest;
  if (digest(body) !== manifest_hash) throw new Error("manifest hash mismatch");
  for (const change of manifest.changes) {
    if (change.after === null) throw new Error("deletion requires separate evidence and approval");
    if (digest(change.before) !== change.before_hash) throw new Error("preimage hash mismatch");
    if (digest(change.after) !== change.after_hash) throw new Error("postimage hash mismatch");
  }
}

export function applyManifest(
  db: DatabaseSync,
  manifest: Manifest,
  opts: { failBeforeCommit?: boolean } = {},
): string {
  validateManifest(manifest);
  const prior = db
    .prepare("SELECT manifest_hash FROM repair_journal WHERE repair_id=?")
    .get(manifest.repair_id) as { manifest_hash: string } | undefined;
  if (prior) {
    if (prior.manifest_hash !== manifest.manifest_hash) {
      throw new Error("repair ID already used for another manifest");
    }
    return "already-committed";
  }
  db.exec("BEGIN IMMEDIATE");
  try {
    for (const change of manifest.changes) {
      const current = rowState(db, change.key);
      if (digest(current) !== change.before_hash) {
        throw new Error(`preimage changed since review: ${change.key}`);
      }
      record(db, change.key, change.after);
    }
    if (opts.failBeforeCommit) throw new Error("simulated process failure before commit");
    db.prepare("INSERT INTO repair_journal(repair_id,manifest_hash) VALUES(?,?)").run(
      manifest.repair_id,
      manifest.manifest_hash,
    );
    db.exec("COMMIT");
    return "committed";
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

function writeJson(filePath: string, value: unknown): void {
  fs.writeFileSync(filePath, JSON.stringify(sortDeep(value), null, 2) + "\n", "utf8");
  fs.chmodSync(filePath, 0o444);
}

export function run(out: string): void {
  if (fs.existsSync(out) && fs.readdirSync(out).length > 0) {
    throw new Error(`output directory is not empty: ${out}`);
  }
  fs.mkdirSync(out, { recursive: true });
  const dbPath = path.join(out, "recovery.sqlite");
  setup(dbPath);
  let db = new DatabaseSync(dbPath);
  const sourcePath = path.join(out, "evidence.sqlite");
  db.exec("PRAGMA wal_checkpoint(FULL)");
  db.close();
  fs.writeFileSync(sourcePath, fs.readFileSync(dbPath));
  fs.chmodSync(sourcePath, 0o444);
  const sourceHash = createHash("sha256").update(fs.readFileSync(sourcePath)).digest("hex");
  db = new DatabaseSync(dbPath);
  try {
    const before = {
      "seat-1": rowState(db, "seat-1"),
      "seat-2": rowState(db, "seat-2"),
      "seat-3": rowState(db, "seat-3"),
    };
    let manifest = buildManifest(db, "repair-2026-001");
    manifest.source_file_sha256 = sourceHash;
    const { manifest_hash: _, ...body1 } = manifest;
    manifest.manifest_hash = digest(body1);
    writeJson(path.join(out, "repair-manifest.json"), manifest);

    const tampered: Manifest = JSON.parse(JSON.stringify(manifest));
    tampered.changes[0].after!.owner = "Mallory";
    assert.throws(() => validateManifest(tampered), /hash mismatch/);

    const drift = manifest.changes[0].key;
    const driftState = rowState(db, drift)!;
    db.exec("BEGIN");
    record(db, drift, { owner: "ConcurrentEdit", revision: driftState.revision, status: driftState.status });
    db.exec("COMMIT");
    assert.throws(() => applyManifest(db, manifest), /preimage changed/);
    assert.deepEqual(rowState(db, "seat-2"), before["seat-2"]);

    db.exec("BEGIN");
    record(db, drift, driftState);
    db.exec("COMMIT");
    manifest = buildManifest(db, "repair-2026-002");
    manifest.source_file_sha256 = sourceHash;
    const { manifest_hash: __, ...body2 } = manifest;
    manifest.manifest_hash = digest(body2);
    writeJson(path.join(out, "repair-manifest-approved.json"), manifest);

    assert.throws(() => applyManifest(db, manifest, { failBeforeCommit: true }), /simulated process failure/);
    assert.deepEqual(rowState(db, "seat-1"), before["seat-1"]);
    assert.deepEqual(rowState(db, "seat-2"), before["seat-2"]);
    assert.equal(applyManifest(db, manifest), "committed");

    const afterCommit = {
      "seat-1": rowState(db, "seat-1"),
      "seat-2": rowState(db, "seat-2"),
      "seat-3": rowState(db, "seat-3"),
    };
    assert.equal(applyManifest(db, manifest), "already-committed");
    assert.deepEqual(
      { "seat-1": rowState(db, "seat-1"), "seat-2": rowState(db, "seat-2"), "seat-3": rowState(db, "seat-3") },
      afterCommit,
    );

    assert.equal(createHash("sha256").update(fs.readFileSync(sourcePath)).digest("hex"), sourceHash);
    const source = new DatabaseSync(sourcePath, { readOnly: true });
    let expected: Record<string, SeatState>;
    try {
      expected = expectedRows(source);
    } finally {
      source.close();
    }
    const actualRows = db.prepare("SELECT seat_id,owner,revision,status FROM seats").all() as Array<{
      seat_id: string;
      owner: string;
      revision: number;
      status: string;
    }>;
    const actual: Record<string, SeatState> = {};
    for (const r of actualRows) {
      actual[r.seat_id] = { owner: r.owner, revision: Number(r.revision), status: r.status };
    }
    assert.deepEqual(actual, expected);
    assert.deepEqual(afterCommit["seat-3"], before["seat-3"]);
    const eff = db.prepare("SELECT state FROM external_effects WHERE effect_id='receipt-1'").get() as {
      state: string;
    };
    assert.equal(eff.state, "sent");
    const rec = db.prepare("SELECT COUNT(*) AS n FROM effect_reconciliation").get() as { n: number };
    assert.equal(Number(rec.n), 0);

    const report = {
      repair_id: manifest.repair_id,
      source_evidence_sha256: sourceHash,
      manifest_sha256: manifest.manifest_hash,
      changed_keys: manifest.changes.map((c) => c.key),
      preserved_newer_key: "seat-3",
      before,
      after: afterCommit,
      external_effects_replayed: false,
    };
    writeJson(path.join(out, "repair-result.json"), report);
    console.log(`PASS: selective repair, rollback, replay, and validation; evidence: ${out}`);
    console.log(`changed=${report.changed_keys.join(",")}; preserved=seat-3; external effects replayed=0`);
  } finally {
    db.close();
  }
}

if (import.meta.main) {
  let out = "recovery-drill-output";
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--out" && i + 1 < args.length) out = args[++i];
  }
  run(out);
}
