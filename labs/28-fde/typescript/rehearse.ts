/** Offline FDE practice: restricted CSV import, SHA-256 verification, and cohort scoring. */
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const DATA = path.resolve(import.meta.dirname, "..", "fixtures");
const SITES = new Set(["east", "west"]);

class Rejected extends Error {}

function need(cond: boolean, reason: string): asserts cond {
  if (!cond) throw new Rejected(reason);
}

function check(cond: boolean, reason: string): asserts cond {
  if (!cond) throw new Error(reason);
}

function sha256Hex(buf: Buffer): string {
  return createHash("sha256").update(buf).digest("hex");
}

function parseCsvStrict(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let fieldStart = true;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      fieldStart = false;
    } else if (ch === '"' && fieldStart) {
      inQuotes = true;
      fieldStart = false;
    } else if (ch === '"') {
      throw new Rejected("encoding or quoting");
    } else if (ch === ",") {
      row.push(field);
      field = "";
      fieldStart = true;
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      fieldStart = true;
    } else {
      field += ch;
      fieldStart = false;
    }
  }
  if (inQuotes) throw new Rejected("encoding or quoting");
  if (!fieldStart || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function parseTable(payload: Buffer, fields: string): string[][] {
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(payload);
  } catch {
    throw new Rejected("encoding or quoting");
  }
  const expected = fields.split(" ");
  const all = parseCsvStrict(text);
  need(all.length > 0 && JSON.stringify(all[0]) === JSON.stringify(expected), "schema");
  const rows = all.slice(1);
  need(rows.every((r) => r.length === expected.length), "column count");
  return rows;
}

interface Manifest {
  tenant: string;
  sequence: number;
  rows: number;
  sha256: string;
}

function fixtureManifest(tenant: string, sequence: number, payload: Buffer): Manifest {
  const lines = parseCsvStrict(payload.toString("utf8"));
  return { tenant, sequence, rows: lines.length - 1, sha256: sha256Hex(payload) };
}

function setup(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE batch(tenant TEXT, seq INTEGER, digest TEXT, PRIMARY KEY(tenant, seq));
    CREATE TABLE ticket(tenant TEXT, term TEXT, id TEXT, rev INTEGER, team TEXT,
                        PRIMARY KEY(tenant, term, id));
    CREATE TABLE config(tenant TEXT PRIMARY KEY, mode TEXT, generation INTEGER);
    INSERT INTO config VALUES ('east','manual',0), ('west','manual',0);
  `);
}

function ingest(db: DatabaseSync, scope: string, manifest: Manifest, payload: Buffer): Record<string, number> {
  need(SITES.has(scope) && scope === manifest.tenant, "scope");
  const seq = manifest.sequence;
  need(Number.isInteger(seq) && seq > 0, "sequence");
  const digest = sha256Hex(payload);
  need(digest === manifest.sha256, "checksum");
  const rows = parseTable(payload, "tenant term ticket revision action team");
  need(Number.isInteger(manifest.rows) && rows.length === manifest.rows, "row count");
  const counts: Record<string, number> = {};
  db.exec("BEGIN IMMEDIATE");
  try {
    const existing = db
      .prepare("SELECT digest FROM batch WHERE tenant=? AND seq=?")
      .get(scope, seq) as { digest: string } | undefined;
    if (existing) {
      need(existing.digest === digest, "changed batch");
      db.exec("COMMIT");
      return { replayed_batch: 1 };
    }
    const lastRow = db
      .prepare("SELECT coalesce(max(seq),0) AS m FROM batch WHERE tenant=?")
      .get(scope) as { m: number };
    need(seq === Number(lastRow.m) + 1, "gap");
    for (const [tenant, term, ticket, revision, action, team] of rows) {
      need(tenant === scope, "foreign row");
      need(/^[0-9]{4}[AB]$/.test(term) && /^[0-9]{3}$/.test(ticket), "identity");
      need(/^[1-9][0-9]{0,8}$/.test(revision), "revision");
      need(
        (action === "delete" && team === "") ||
          (action === "upsert" && new Set(["registrar", "finance", "advising"]).has(team)),
        "action",
      );
      const value = team || null;
      const rev = Number(revision);
      const old = db
        .prepare("SELECT rev,team FROM ticket WHERE tenant=? AND term=? AND id=?")
        .get(tenant, term, ticket) as { rev: number; team: string | null } | undefined;
      if (old && rev < Number(old.rev)) {
        counts.stale = (counts.stale ?? 0) + 1;
        continue;
      }
      if (old && rev === Number(old.rev)) {
        need(old.team === value, "revision conflict");
        counts.same_revision = (counts.same_revision ?? 0) + 1;
        continue;
      }
      db.prepare(
        `INSERT INTO ticket VALUES (?,?,?,?,?) ON CONFLICT(tenant,term,id)
         DO UPDATE SET rev=excluded.rev,team=excluded.team`,
      ).run(tenant, term, ticket, rev, value);
      counts.applied = (counts.applied ?? 0) + 1;
    }
    db.prepare("INSERT INTO batch VALUES (?,?,?)").run(scope, seq, digest);
    db.exec("COMMIT");
    return counts;
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

function readTicket(db: DatabaseSync, scope: string, tenant: string, term: string, ticket: string) {
  need(SITES.has(scope) && scope === tenant, "scope");
  const row = db
    .prepare("SELECT rev,team FROM ticket WHERE tenant=? AND term=? AND id=?")
    .get(scope, term, ticket) as { rev: number; team: string | null } | undefined;
  return row ? [Number(row.rev), row.team] : null;
}

function switchMode(db: DatabaseSync, scope: string, expected: number, mode: string): void {
  need(mode === "manual" || mode === "shadow", "mode");
  db.exec("BEGIN");
  try {
    const res = db
      .prepare("UPDATE config SET mode=?,generation=generation+1 WHERE tenant=? AND generation=?")
      .run(mode, scope, expected);
    need(Number(res.changes) === 1, "stale change");
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

function route(db: DatabaseSync, tenant: string, term: string, ticket: string): string {
  const mode = db.prepare("SELECT mode FROM config WHERE tenant=?").get(tenant) as { mode: string } | undefined;
  need(mode !== undefined, "scope");
  const row = readTicket(db, tenant, tenant, term, ticket);
  if (row === null || row[1] === null) return "unavailable";
  return mode.mode === "manual" ? "manual queue" : "shadow only";
}

function gcd(a: bigint, b: bigint): bigint {
  while (b !== 0n) [a, b] = [b, a % b];
  return a;
}

class Frac {
  readonly n: bigint;
  readonly d: bigint;
  constructor(n: number | bigint, d: number | bigint = 1n) {
    let nn = BigInt(n);
    let dd = BigInt(d);
    if (dd < 0n) {
      nn = -nn;
      dd = -dd;
    }
    const g = gcd(nn < 0n ? -nn : nn, dd);
    this.n = nn / g;
    this.d = dd / g;
  }
  sub(o: Frac): Frac {
    return new Frac(this.n * o.d - o.n * this.d, this.d * o.d);
  }
  lt(o: Frac): boolean {
    return this.n * o.d < o.n * this.d;
  }
  pct(): number {
    return Math.round((Number(this.n) / Number(this.d)) * 10000) / 100;
  }
}

function score(payload: Buffer) {
  const cells = new Map<string, [number, number, number, number]>();
  const required = ["day:existing", "day:assisted", "night:existing", "night:assisted"];
  for (const [shift, arm, ...values] of parseTable(payload, "shift arm eligible opened good unknown")) {
    const key = `${shift}:${arm}`;
    need(required.includes(key) && !cells.has(key), "cohort identity");
    need(values.every((v) => /^[0-9]{1,9}$/.test(v)), "counts");
    const [n, opened, good, unknown] = values.map(Number);
    need(n > 0 && opened <= n && good + unknown <= n && (arm !== "existing" || opened === 0), "denominator");
    cells.set(key, [n, opened, good, unknown]);
  }
  need(cells.size === 4, "missing cohort");
  for (const arm of ["existing", "assisted"]) {
    const d = cells.get(`day:${arm}`)!;
    const ni = cells.get(`night:${arm}`)!;
    cells.set(`all:${arm}`, [d[0] + ni[0], d[1] + ni[1], d[2] + ni[2], d[3] + ni[3]]);
  }
  const output: Record<string, any> = {};
  const reasons: string[] = [];
  for (const shift of ["day", "night", "all"]) {
    const [n0, , g0, u0] = cells.get(`${shift}:existing`)!;
    const [n1, opened, g1, u1] = cells.get(`${shift}:assisted`)!;
    const low = new Frac(g1, n1).sub(new Frac(g0 + u0, n0));
    const high = new Frac(g1 + u1, n1).sub(new Frac(g0, n0));
    const threshold = new Frac(shift === "all" ? 5 : -3, 100);
    if (high.lt(threshold)) reasons.push(`${shift} fails even in the best case`);
    else if (low.lt(threshold)) reasons.push(`${shift} has unresolved outcomes spanning the threshold`);
    output[shift] = {
      existing: cells.get(`${shift}:existing`),
      assisted: cells.get(`${shift}:assisted`),
      reach_pct: new Frac(opened, n1).pct(),
      delta_pp: [low.pct(), high.pct()],
    };
  }
  return {
    recommendation: reasons.length > 0 ? "HOLD" : "REVIEW ONLY",
    reasons,
    columns: ["eligible", "opened", "good", "unknown"],
    cohorts: output,
  };
}

function dbState(db: DatabaseSync): string {
  return JSON.stringify(
    ["batch", "ticket", "config"].map((t) => db.prepare(`SELECT * FROM ${t} ORDER BY rowid`).all()),
  );
}

function exercise(out: string): void {
  const manifests = JSON.parse(fs.readFileSync(path.join(DATA, "manifests.json"), "utf8"));
  const east = fs.readFileSync(path.join(DATA, "east-1.csv"));
  const west = fs.readFileSync(path.join(DATA, "west-1.csv"));
  const second = fs.readFileSync(path.join(DATA, "east-2.csv"));
  const m1: Manifest = manifests["east-1.csv"];
  const mw: Manifest = manifests["west-1.csv"];
  const m2: Manifest = manifests["east-2.csv"];
  const cohort = fs.readFileSync(path.join(DATA, "cohorts.csv"));
  const events: any[] = [];
  const dbPath = path.join(out, "site.db");

  let outcome: ReturnType<typeof score>;
  const db = new DatabaseSync(dbPath);
  try {
    setup(db);
    const reject = (reason: string, fn: () => unknown) => {
      const before = dbState(db);
      let caught = false;
      try {
        fn();
      } catch (err) {
        if (err instanceof Rejected) {
          check(err.message === reason, `unexpected rejection: ${err.message}`);
          caught = true;
        } else {
          throw err;
        }
      }
      check(caught, `accepted invalid input: ${reason}`);
      check(before === dbState(db), "rejection changed local state");
      events.push({ rejected: reason, state_unchanged: true });
    };

    reject("gap", () => ingest(db, "east", m2, second));
    reject("checksum", () => ingest(db, "east", m1, east.subarray(0, -12)));
    reject("row count", () => ingest(db, "east", { ...m1, rows: 3 }, east));
    reject("scope", () => ingest(db, "west", m1, east));
    for (const [site, manifest, data] of [
      ["east", m1, east],
      ["west", mw, west],
    ] as const) {
      check(JSON.stringify(ingest(db, site, manifest, data)) === JSON.stringify({ applied: 2 }), "initial import");
    }
    reject("scope", () => readTicket(db, "east", "west", "2026B", "007"));
    check(JSON.stringify(readTicket(db, "west", "west", "2026B", "007")) === '[1,"finance"]', "wrong tenant");
    const altered = Buffer.from(east.toString("utf8").replace("registrar", "advising"), "utf8");
    reject("changed batch", () => ingest(db, "east", fixtureManifest("east", 1, altered), altered));

    for (const [reason, suffix] of [
      ["foreign row", "west,2026B,111,1,upsert,finance\n"],
      ["revision conflict", "east,2026B,008,2,upsert,finance\n"],
      ["action", "east,2026B,007,6,delete,finance\n"],
    ] as const) {
      const broken = Buffer.concat([second, Buffer.from(suffix, "utf8")]);
      reject(reason, () => ingest(db, "east", fixtureManifest("east", 2, broken), broken));
    }

    switchMode(db, "east", 0, "shadow");
    check(route(db, "east", "2026B", "008") === "shadow only", "shadow switch");
    const result = ingest(db, "east", m2, second);
    check(result.applied === 2 && result.stale === 1 && result.same_revision === 1, "ordering");
    events.push({ east_batch_2: result });
    check(ingest(db, "east", m2, second).replayed_batch === 1, "lost reply replay");

    const lastTwoNl = cohort.toString("utf8").split("\n").slice(0, -2).join("\n");
    reject("missing cohort", () => score(Buffer.from(lastTwoNl, "utf8")));
    reject("denominator", () => score(Buffer.from(cohort.toString("utf8").replace("60,18,28,0", "60,18,28,55"), "utf8")));
    const approve = Buffer.from(cohort.toString("utf8").replace("60,18,28,0", "60,18,40,0"), "utf8");
    check(score(approve).recommendation === "REVIEW ONLY", "review condition");
    const unclear = score(Buffer.from(cohort.toString("utf8").replace("60,18,28,0", "60,18,28,12"), "utf8"));
    check(unclear.reasons[0] === "night has unresolved outcomes spanning the threshold", "uncertainty condition");
    outcome = score(cohort);
    check(outcome.reasons[0] === "night fails even in the best case", "expected night regression");

    const beforeCfg = JSON.stringify(db.prepare("SELECT * FROM batch ORDER BY rowid").all()) +
      JSON.stringify(db.prepare("SELECT * FROM ticket ORDER BY rowid").all());
    switchMode(db, "east", 1, "manual");
    reject("stale change", () => switchMode(db, "east", 1, "shadow"));
    const afterCfg = JSON.stringify(db.prepare("SELECT * FROM batch ORDER BY rowid").all()) +
      JSON.stringify(db.prepare("SELECT * FROM ticket ORDER BY rowid").all());
    check(beforeCfg === afterCfg, "withdrawal changed source facts");
  } finally {
    db.close();
  }

  const ro = new DatabaseSync(dbPath, { readOnly: true });
  try {
    check(JSON.stringify(readTicket(ro, "east", "east", "2026B", "007")) === "[5,null]", "deletion lost");
    check(JSON.stringify(readTicket(ro, "west", "west", "2026B", "007")) === '[1,"finance"]', "tenant changed");
    check(route(ro, "east", "2026B", "007") === "unavailable", "deleted item returned");
    check(route(ro, "east", "2026B", "008") === "manual queue", "fallback failed");
    const cfgs = ro.prepare("SELECT tenant, mode, generation FROM config ORDER BY tenant").all() as Array<{
      tenant: string;
      mode: string;
      generation: number;
    }>;
    check(
      JSON.stringify(cfgs.map((c) => [c.tenant, c.mode, Number(c.generation)])) ===
        '[["east","manual",2],["west","manual",0]]',
      "unexpected rollout",
    );
    events.push({ reopened_read_only: true, manual_route: true, deletion_preserved: true, west_unchanged: true });
  } finally {
    ro.close();
  }

  const pkgHashes: Record<string, string> = {};
  for (const name of fs.readdirSync(DATA).sort()) {
    const p = path.join(DATA, name);
    if (fs.statSync(p).isFile()) pkgHashes[name] = sha256Hex(fs.readFileSync(p));
  }
  const evidence = {
    synthetic: true,
    package_sha256: pkgHashes,
    checks: events,
    decision: outcome,
    customer_acceptance: "unverified",
  };
  fs.writeFileSync(path.join(out, "decision.json"), JSON.stringify(evidence, null, 2) + "\n", "utf8");
  fs.writeFileSync(path.join(out, "handover.md"), `# Synthetic customer handover\n\nDecision: **${outcome.recommendation}**.\n`, "utf8");
  console.log("FDE exercise passed. Expected expansion decision:", outcome.recommendation);
  console.log("Rejected and verified unchanged:", events.filter((e) => "rejected" in e).length);
  for (const [shift, row] of Object.entries<any>(outcome.cohorts)) {
    console.log(shift, "reach %", row.reach_pct, "change in percentage points", row.delta_pp);
  }
}

const args = process.argv.slice(2);
if (args[0] === "--score" && args[1]) {
  console.log(JSON.stringify(score(fs.readFileSync(args[1])), null, 2));
} else if (args[0] === "--out" && args[1]) {
  fs.mkdirSync(args[1], { mode: 0o700 });
  exercise(path.resolve(args[1]));
} else {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ts-fde-"));
  try {
    exercise(tmp);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
