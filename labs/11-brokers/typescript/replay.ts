/** Local durable inbox+ledger replay check using node:sqlite. */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

class Ledger {
  private readonly dbPath: string;

  constructor(dbPath: string) {
    this.dbPath = dbPath;
    const db = new DatabaseSync(dbPath);
    try {
      db.exec(`
        CREATE TABLE inbox(event TEXT PRIMARY KEY, amount INTEGER NOT NULL);
        CREATE TABLE credit(event TEXT, amount INTEGER NOT NULL);
      `);
    } finally {
      db.close();
    }
  }

  apply(payload: string): number {
    const e = JSON.parse(payload) as { event: string; amount: number };
    const db = new DatabaseSync(this.dbPath);
    try {
      db.exec("BEGIN IMMEDIATE");
      try {
        const res = db
          .prepare("INSERT INTO inbox VALUES(?,?) ON CONFLICT(event) DO NOTHING")
          .run(e.event, e.amount);
        const inserted = Number(res.changes);
        if (inserted > 0) {
          db.prepare("INSERT INTO credit VALUES(?,?)").run(e.event, e.amount);
        } else {
          const old = db.prepare("SELECT amount FROM inbox WHERE event=?").get(e.event) as
            | { amount: number }
            | undefined;
          if (!old || old.amount !== e.amount) {
            throw new Error("conflicting payload");
          }
        }
        db.exec("COMMIT");
        console.log(inserted ? "committed" : "replay suppressed", e.event);
        return inserted;
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
    } finally {
      db.close();
    }
  }

  rows(): Array<[string, number]> {
    const db = new DatabaseSync(this.dbPath);
    try {
      const r = db.prepare("SELECT event, amount FROM credit ORDER BY event").all() as Array<{
        event: string;
        amount: number;
      }>;
      return r.map((x) => [x.event, x.amount]);
    } finally {
      db.close();
    }
  }
}

function eventPayload(key: string, amount: number): string {
  return JSON.stringify({ event: key, amount });
}

function local(db: Ledger): void {
  assert.ok(db.apply(eventPayload("one", 5)), "first");
  assert.ok(!db.apply(eventPayload("one", 5)), "retry");
  assert.throws(() => db.apply(eventPayload("one", 9)), /conflicting payload/);
  assert.deepEqual(db.rows(), [["one", 5]]);
  console.log("Local ledger only. No broker contacted.");
}

const args = process.argv.slice(2);
const mode = args[0] ?? "ledger";
let outDir: string | undefined;
for (let i = 1; i < args.length; i++) {
  if (args[i] === "--out" && i + 1 < args.length) outDir = args[++i];
}
if (mode !== "ledger") {
  console.error(`Mode '${mode}' requires external broker libraries; use python/replay.py for rabbit/kafka.`);
  process.exit(mode === "rabbit" || mode === "kafka" ? 2 : 1);
}

const tmp = outDir ?? fs.mkdtempSync(path.join(os.tmpdir(), "ts-replay-"));
if (outDir) fs.mkdirSync(outDir, { recursive: true, mode: 0o700 });
try {
  const db = new Ledger(path.join(tmp, "ledger.db"));
  local(db);
} finally {
  if (!outDir) fs.rmSync(tmp, { recursive: true, force: true });
}
