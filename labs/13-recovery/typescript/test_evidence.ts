/** Counterexamples for Chapter 13.9 in TypeScript. */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import {
  applyManifest,
  buildManifest,
  digest,
  expectedRows,
  rowState,
  setup,
  validateManifest,
} from "./repair_drill.ts";

test("CLI drill really commits", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ts-rec-"));
  try {
    const target = path.join(dir, "out");
    const script = path.join(import.meta.dirname, "repair_drill.ts");
    execFileSync(process.execPath, [script, "--out", target], { stdio: "pipe" });
    const db = new DatabaseSync(path.join(target, "recovery.sqlite"));
    try {
      const cnt = db.prepare("SELECT count(*) AS n FROM repair_journal").get() as { n: number };
      assert.equal(Number(cnt.n), 1);
      assert.equal(rowState(db, "seat-1")?.owner, "Alice");
      assert.equal(rowState(db, "seat-2")?.owner, "Bob");
    } finally {
      db.close();
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("missing source is not a delete", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ts-rec-"));
  try {
    const p = path.join(dir, "test.sqlite");
    setup(p);
    const db = new DatabaseSync(p);
    try {
      db.exec("DELETE FROM business_events WHERE seat_id='seat-3'");
      assert.throws(() => buildManifest(db, "partial"), /missing source/);
      assert.equal(rowState(db, "seat-3")?.owner, "Dana");
    } finally {
      db.close();
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("even a rehashed delete requires separate authority", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ts-rec-"));
  try {
    const p = path.join(dir, "test.sqlite");
    setup(p);
    const db = new DatabaseSync(p);
    try {
      const m = buildManifest(db, "edit");
      m.changes[0].after = null;
      m.changes[0].after_hash = digest(null);
      const { manifest_hash: _, ...body } = m;
      m.manifest_hash = digest(body);
      assert.throws(() => validateManifest(m), /deletion/);
    } finally {
      db.close();
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("shared false history can pass", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ts-rec-"));
  try {
    const p = path.join(dir, "test.sqlite");
    setup(p);
    const db = new DatabaseSync(p);
    try {
      const wrong = { event_id: "evt-001", seat_id: "seat-1", revision: 7, owner: "Mallory", status: "active" };
      db.prepare("UPDATE business_events SET owner=?, payload_hash=? WHERE event_id=?").run(
        wrong.owner,
        digest(wrong),
        wrong.event_id,
      );
      applyManifest(db, buildManifest(db, "shared-error"));
      for (const [key, exp] of Object.entries(expectedRows(db))) {
        assert.deepEqual(rowState(db, key), exp);
      }
      const state = rowState(db, "seat-1")!;
      assert.notDeepEqual([state.revision, state.owner], [7, "Alice"]);
    } finally {
      db.close();
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("changed second key rolls back first write", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ts-rec-"));
  try {
    const p = path.join(dir, "test.sqlite");
    setup(p);
    const db = new DatabaseSync(p);
    try {
      const m = buildManifest(db, "drift");
      const before = rowState(db, "seat-1");
      db.exec("INSERT INTO seats VALUES ('seat-2','NewOwner',5,'active')");
      assert.throws(() => applyManifest(db, m), /preimage changed/);
      assert.deepEqual(rowState(db, "seat-1"), before);
      assert.equal(rowState(db, "seat-2")?.owner, "NewOwner");
      const cnt = db.prepare("SELECT count(*) AS n FROM repair_journal").get() as { n: number };
      assert.equal(Number(cnt.n), 0);
    } finally {
      db.close();
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
