/** Replay two synthetic regions. No network, shell commands or production writes. */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const FIELDS = ["minute", "site", "revision", "due", "bad", "cumulative_due", "cumulative_bad"];
const OBS = [
  "minute", "site", "revision", "checkpoint_age_s", "cumulative_due",
  "cumulative_bad", "unverified_slots", "exact_5m_burn", "exact_1h_burn",
  "evidence_missing", "decision",
];
const THRESHOLD = 14.4;

type LedgerRow = [number, string, string, number, number, number, number];
type VisibleRow = [
  number, string, string, number, number, number, number,
  number | null, number | null, boolean, string,
];
type ChangeRow = [number, string, string];

function burn(counts: Array<number | null>, window: number): number | null {
  if (counts.length < window) return null;
  const slice = counts.slice(-window);
  if (slice.some((x) => x === null)) return null;
  const sum = (slice as number[]).reduce((a, b) => a + b, 0);
  return sum / (1000 * window) / 0.001;
}

export function replay(action: "rollback" | "wait"): [LedgerRow[], VisibleRow[], ChangeRow[]] {
  const ledger: LedgerRow[] = [];
  const visible: VisibleRow[] = [];
  const changes: ChangeRow[] = [];
  for (const site of ["A", "B"] as const) {
    let history: Array<number | null> = [];
    let totalBad = 0;
    let verified = 0;
    let checkpoint = 0;
    let streak = 0;
    let previous = "observe";
    let withdrawn = false;
    for (let t = 1; t <= 75; t++) {
      const candidate = site === "B" && t >= 61 && !withdrawn;
      const revision = candidate ? "r2" : "r1";
      const bad = candidate ? 200 : 0;
      totalBad += bad;
      ledger.push([t, site, revision, 1000, bad, 1000 * t, totalBad]);
      const reporting = !(site === "B" && t >= 66 && t <= 68);
      if (reporting) {
        history = ledger.filter((r) => r[1] === site).map((r) => r[4]);
        checkpoint = t;
        verified = totalBad;
      } else {
        history.push(null);
      }
      const age = (t - checkpoint) * 60;
      const unknown = (t - checkpoint) * 1000;
      const shortB = burn(history, 5);
      const longB = burn(history, 60);
      const fast = shortB !== null && longB !== null && Math.min(shortB, longB) > THRESHOLD;
      streak = reporting && bad === 0 && !candidate ? streak + 1 : 0;
      let decision = "observe";
      if (site === "B" && t >= 61) {
        if (unknown) decision = "hold, verify independently";
        else if (fast && !withdrawn && action === "rollback") {
          decision = "withdraw r2 after this minute";
          withdrawn = true;
        } else if (fast && !withdrawn) decision = "page, no intervention in control";
        else if (!withdrawn) decision = "investigate canary";
        else if (streak >= 5) decision = "service recovered, hold release";
        else decision = "verify recovery";
      }
      visible.push([
        t, site, revision, age, 1000 * checkpoint, verified, unknown,
        shortB, longB, age > 90, decision,
      ]);
      if (decision !== previous) changes.push([t, site, decision]);
      previous = decision;
    }
  }
  const cmp = (a: [number, string, ...unknown[]], b: [number, string, ...unknown[]]) =>
    a[0] !== b[0] ? a[0] - b[0] : a[1].localeCompare(b[1]);
  ledger.sort(cmp);
  visible.sort(cmp);
  changes.sort(cmp);
  return [ledger, visible, changes];
}

function summary(ledger: LedgerRow[]) {
  const b = ledger.filter((r) => r[1] === "B");
  const last = b[b.length - 1];
  return { site: "B", eligible: last[5], bad: last[6], good: last[5] - last[6], last_revision: last[2] };
}

function writeCsv(filePath: string, header: string[], rows: unknown[][]): void {
  const lines = [
    header.join(","),
    ...rows.map((r) =>
      r
        .map((cell) => {
          const s = cell === null || cell === undefined ? "" : String(cell);
          return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
        })
        .join(","),
    ),
  ];
  fs.writeFileSync(filePath, lines.join("\n") + "\n", "utf8");
}

function runTests(): void {
  test("detection, missing, recovery, counterfactual, accounting", () => {
    const [audit, obs] = replay("rollback");
    const b = new Map<number, Record<string, any>>();
    const a: VisibleRow[] = [];
    for (const r of obs) {
      if (r[1] === "B") b.set(r[0], Object.fromEntries(OBS.map((k, i) => [k, r[i]])));
      else a.push(r);
    }
    assert.ok(b.get(64)!.exact_1h_burn < THRESHOLD);
    assert.ok(Math.abs(b.get(65)!.exact_1h_burn - 1000 / 60) < 1e-7);
    assert.equal(b.get(65)!.exact_5m_burn, 200);
    assert.equal(b.get(65)!.revision, "r2");
    assert.equal(b.get(66)!.revision, "r1");

    assert.equal(b.get(66)!.evidence_missing, false);
    assert.equal(b.get(67)!.evidence_missing, true);
    assert.equal(b.get(68)!.exact_5m_burn, null);
    assert.equal(b.get(68)!.unverified_slots, 3000);
    assert.equal(b.get(69)!.unverified_slots, 0);
    assert.equal(b.get(69)!.cumulative_bad, 1000);

    assert.equal(b.get(72)!.decision, "verify recovery");
    assert.equal(b.get(73)!.decision, "service recovered, hold release");
    assert.ok(b.get(73)!.exact_1h_burn > THRESHOLD);
    assert.equal(b.get(73)!.exact_5m_burn, 0);

    assert.equal(summary(audit).bad, 1000);
    assert.equal(summary(replay("wait")[0]).bad, 3000);
    assert.ok(a.every((r) => r[5] === 0 && r[6] === 0));

    for (const site of ["A", "B"] as const) {
      const rows = audit.filter((r) => r[1] === site);
      assert.equal(rows.reduce((s, r) => s + r[3], 0), rows[rows.length - 1][5]);
      assert.equal(rows.reduce((s, r) => s + r[4], 0), rows[rows.length - 1][6]);
    }
  });
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  if (args.includes("--test")) {
    runTests();
  } else {
    let out = "";
    let action: "rollback" | "wait" = "rollback";
    for (let i = 0; i < args.length; i++) {
      if (args[i] === "--out") out = args[++i];
      else if (args[i] === "--action") action = args[++i] as "rollback" | "wait";
    }
    if (!out) {
      console.error("usage: node rehearse.ts --test | --out <dir> [--action rollback|wait]");
      process.exit(1);
    }
    const [ledger, visible, changes] = replay(action);
    fs.mkdirSync(out, { recursive: false });
    writeCsv(path.join(out, "observer.csv"), OBS, visible);
    writeCsv(path.join(out, "audit-after-replay.csv"), FIELDS, ledger);
    writeCsv(path.join(out, "timeline.csv"), ["minute", "site", "decision"], changes);
    fs.writeFileSync(path.join(out, "review.json"), JSON.stringify(summary(ledger), null, 2) + "\n", "utf8");
    console.log("Read observer.csv first. Keep timeline.csv, audit-after-replay.csv and review.json closed until review.");
  }
}
