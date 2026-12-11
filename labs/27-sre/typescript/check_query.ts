/** Validate duplicates.sql against clean and conflicting booking fixtures. */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const db = new DatabaseSync(":memory:");
const query = fs.readFileSync(path.resolve(import.meta.dirname, "..", "duplicates.sql"), "utf8");
db.exec(`
  CREATE TABLE booking(class_id INTEGER, seat_id INTEGER, status TEXT);
  INSERT INTO booking VALUES (1,2,'active'),(1,2,'cancelled'),(2,2,'active');
`);
assert.deepEqual(db.prepare(query).all(), []);
db.exec("INSERT INTO booking VALUES (1,2,'active')");
const rows = db.prepare(query).all() as Array<{ class_id: number; seat_id: number; active_rows: number }>;
assert.deepEqual(rows.map((r) => [Number(r.class_id), Number(r.seat_id), Number(r.active_rows)]), [[1, 2, 2]]);
db.close();
console.log("Clean and conflicting fixtures passed.");
