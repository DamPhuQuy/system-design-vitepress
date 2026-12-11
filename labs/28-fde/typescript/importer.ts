/** Restricted import state-machine assertions in TypeScript using node:sqlite. */
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";

const db = new DatabaseSync(":memory:");
db.exec(`
  CREATE TABLE current_case(
    tenant TEXT, ticket TEXT, rev INTEGER NOT NULL, category TEXT,
    PRIMARY KEY(tenant, ticket));
  CREATE TABLE conflict(
    tenant TEXT, ticket TEXT, rev INTEGER NOT NULL,
    PRIMARY KEY(tenant, ticket, rev));
`);

function apply(tenant: string, ticket: string, rev: number, category: string | null): string {
  db.exec("BEGIN");
  try {
    const old = db
      .prepare("SELECT rev, category FROM current_case WHERE tenant=? AND ticket=?")
      .get(tenant, ticket) as { rev: number; category: string | null } | undefined;
    if (old && rev < Number(old.rev)) {
      db.exec("COMMIT");
      return "stale";
    }
    if (old && rev === Number(old.rev)) {
      if (category === old.category) {
        db.exec("COMMIT");
        return "duplicate";
      }
      db.prepare("INSERT OR IGNORE INTO conflict VALUES(?,?,?)").run(tenant, ticket, rev);
      db.exec("COMMIT");
      return "investigate";
    }
    db.prepare(
      `INSERT INTO current_case VALUES(?,?,?,?)
       ON CONFLICT(tenant,ticket) DO UPDATE SET
         rev=excluded.rev, category=excluded.category`,
    ).run(tenant, ticket, rev, category);
    db.exec("COMMIT");
    return "applied";
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

const events: Array<[string, string, number, string | null]> = [
  ["east", "007", 3, "course"],
  ["west", "007", 1, "billing"],
  ["east", "007", 3, "course"],
  ["west", "007", 1, "course"],
  ["east", "007", 5, null],
  ["east", "007", 4, "course"],
];
const results = events.map((e) => apply(...e));
const rows = (
  db.prepare("SELECT tenant, ticket, rev, category FROM current_case ORDER BY tenant").all() as Array<{
    tenant: string;
    ticket: string;
    rev: number;
    category: string | null;
  }>
).map((r) => [r.tenant, r.ticket, Number(r.rev), r.category]);
const issues = (
  db.prepare("SELECT tenant, ticket, rev FROM conflict").all() as Array<{
    tenant: string;
    ticket: string;
    rev: number;
  }>
).map((r) => [r.tenant, r.ticket, Number(r.rev)]);

console.log(JSON.stringify(results), JSON.stringify(rows), JSON.stringify(issues));
assert.deepEqual(results, ["applied", "applied", "duplicate", "investigate", "applied", "stale"]);
assert.deepEqual(rows, [["east", "007", 5, null], ["west", "007", 1, "billing"]]);
assert.deepEqual(issues, [["west", "007", 1]]);
db.close();
