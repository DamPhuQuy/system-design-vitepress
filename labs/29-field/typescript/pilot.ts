/** In-memory SQLite pilot check for modes normal, link, drift. */
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";

function requireCond(ok: boolean, message: string): void {
  if (!ok) throw new Error(message);
}

type EventTuple = [string, number, number, number];

function load(db: DatabaseSync, scope: string, event: EventTuple): string {
  const [site, slot, label, received] = event;
  requireCond(site === scope, "wrong site");
  requireCond(label === 0 || label === 1, "unknown label");
  const scheduled = db.prepare("SELECT due FROM expected WHERE site=? AND slot=?").get(site, slot) as
    | { due: number }
    | undefined;
  requireCond(scheduled !== undefined, "unscheduled");
  requireCond(received >= Number(scheduled.due), "invalid clock");
  db.exec("BEGIN");
  try {
    const res = db
      .prepare("INSERT INTO observed VALUES(?,?,?,?) ON CONFLICT(site,slot) DO NOTHING")
      .run(site, slot, label, received);
    const inserted = Number(res.changes);
    if (!inserted) {
      const prior = db
        .prepare("SELECT flag FROM observed WHERE site=? AND slot=?")
        .get(site, slot) as { flag: number };
      requireCond(Number(prior.flag) === label, "conflicting replay");
    }
    db.exec("COMMIT");
    return inserted ? "new" : "duplicate";
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

interface Counts {
  expected: number;
  issues: number;
  missing: number;
  late: number;
  timely: number;
  alerts: number;
  useful: number;
}

function measure(db: DatabaseSync, site: string): Counts {
  const rows = db
    .prepare(
      `SELECT e.truth, o.flag, o.first_seen-e.due AS delay
       FROM expected e LEFT JOIN observed o USING(site,slot)
       WHERE e.site=?`,
    )
    .all(site) as Array<{ truth: number; flag: number | null; delay: number | null }>;
  const c: Counts = { expected: 0, issues: 0, missing: 0, late: 0, timely: 0, alerts: 0, useful: 0 };
  for (const r of rows) {
    const truth = Number(r.truth);
    c.expected++;
    c.issues += truth;
    if (r.delay === null) {
      c.missing++;
    } else if (Number(r.delay) > 60) {
      c.late++;
    } else {
      const flag = Number(r.flag);
      c.timely++;
      c.alerts += flag;
      c.useful += truth * flag;
    }
  }
  return c;
}

function ratio(n: number, d: number): string {
  return d === 0 ? "undefined" : `${n}/${d} = ${((n / d) * 100).toFixed(1)}%`;
}

function report(site: string, c: Counts): void {
  console.log(
    site,
    "timely", ratio(c.timely, c.expected),
    "late", c.late,
    "missing", c.missing,
    "precision", ratio(c.useful, c.alerts),
    "workflow recall", ratio(c.useful, c.issues),
  );
}

function run(mode: "normal" | "link" | "drift"): void {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(`
      CREATE TABLE expected(site TEXT, slot INTEGER, due INTEGER, truth INTEGER, PRIMARY KEY(site,slot));
      CREATE TABLE observed(site TEXT, slot INTEGER, flag INTEGER, first_seen INTEGER, PRIMARY KEY(site,slot));
    `);
    const events: EventTuple[] = [];
    const ins = db.prepare("INSERT INTO expected VALUES(?,?,?,?)");
    for (const site of ["A", "B"]) {
      for (let i = 0; i < 100; i++) {
        const due = 120 * i;
        const issue = i % 10 === 0 ? 1 : 0;
        const flag = mode !== "drift" || site === "A" ? issue : i % 10 === 1 ? 1 : 0;
        ins.run(site, i, due, issue);
        let delay = 10;
        if (mode === "link" && site === "B") {
          if (i >= 30 && i < 35) continue;
          if (i >= 10 && i < 30) delay += (30 - i) * 120;
        }
        events.push([site, i, flag, due + delay]);
        if (i % 5 === 0) events.push([site, i, flag, due + delay + 1]);
      }
    }
    events.sort((a, b) => a[3] - b[3]);
    const counts = { new: 0, duplicate: 0 };
    for (const e of events) {
      const res = load(db, e[0], e) as "new" | "duplicate";
      counts[res]++;
    }
    console.log(mode, counts);
    const totals: Counts = { expected: 0, issues: 0, missing: 0, late: 0, timely: 0, alerts: 0, useful: 0 };
    for (const site of ["A", "B"]) {
      const c = measure(db, site);
      report(site, c);
      for (const k of Object.keys(totals) as Array<keyof Counts>) totals[k] += c[k];
    }
    report("fleet", totals);
    assert.equal(totals.expected, 200);
    assert.equal(counts.new, totals.timely + totals.late);
    const expected: Record<string, [number, number, number, number]> = {
      normal: [200, 0, 0, 20],
      link: [175, 20, 5, 17],
      drift: [200, 0, 0, 10],
    };
    assert.deepEqual([totals.timely, totals.late, totals.missing, totals.useful], expected[mode]);

    const before = JSON.stringify(db.prepare("SELECT * FROM observed ORDER BY site,slot").all());
    for (const [scope, ev, reason] of [
      ["B", ["A", 0, 1, 12], "wrong site"],
      ["A", ["A", 0, 0, 12], "conflicting replay"],
      ["A", ["A", 100, 1, 13000], "unscheduled"],
      ["A", ["A", 2, 1, 1], "invalid clock"],
      ["A", ["A", 3, 3, 370], "unknown label"],
    ] as Array<[string, EventTuple, string]>) {
      assert.throws(() => load(db, scope, ev), (err: Error) => err.message === reason);
    }
    assert.equal(JSON.stringify(db.prepare("SELECT * FROM observed ORDER BY site,slot").all()), before);
    console.log("five rejection checks passed");
  } finally {
    db.close();
  }
}

const mode = process.argv[2] as "normal" | "link" | "drift";
if (!["normal", "link", "drift"].includes(mode)) {
  console.error("usage: node pilot.ts <normal|link|drift>");
  process.exit(1);
}
run(mode);
