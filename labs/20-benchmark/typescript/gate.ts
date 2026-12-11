/** Evaluate a paired non-inferiority gate from benchmark JSON. */
import fs from "node:fs";

const T95 = [
  0, 12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228,
  2.201, 2.179, 2.16, 2.145, 2.131, 2.12, 2.11, 2.101, 2.093, 2.086, 2.08,
  2.074, 2.069, 2.064, 2.06, 2.056, 2.052, 2.048, 2.045, 2.042,
];
const MIN_PAIRS = 5;
const MAX_P95_REGRESSION_PERCENT = 5.0;
const MAX_THROUGHPUT_LOSS_PERCENT = 5.0;

export type Interval = [number, number, number];
export type Decision = ["PASS" | "REGRESSION" | "INCONCLUSIVE", string, Record<string, Interval | null>];

export function meanInterval(values: number[]): Interval | null {
  const n = values.length;
  if (n < MIN_PAIRS) return null;
  const mean = values.reduce((a, b) => a + b, 0) / n;
  const variance = values.reduce((acc, v) => acc + (v - mean) ** 2, 0) / (n - 1);
  const sd = Math.sqrt(variance);
  const critical = n - 1 < T95.length ? T95[n - 1] : 1.96;
  const halfWidth = (critical * sd) / Math.sqrt(n);
  return [mean, mean - halfWidth, mean + halfWidth];
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function isStrictInt(v: unknown): v is number {
  return typeof v === "number" && Number.isInteger(v);
}

function isStrictNum(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

export function evaluate(report: unknown): Decision {
  if (!isPlainObject(report)) return ["INCONCLUSIVE", "Expected a report object.", {}];
  const pairs = report.pairs;
  if (!Array.isArray(pairs) || pairs.length === 0) return ["INCONCLUSIVE", "No paired runs are present.", {}];
  if (pairs.some((p) => !isPlainObject(p))) return ["INCONCLUSIVE", "Invalid pair.", {}];
  if (pairs.some((p) => p.correct === false)) return ["REGRESSION", "Reported correctness failure.", {}];
  if (pairs.some((p) => p.correct !== true)) return ["INCONCLUSIVE", "Missing correctness evidence.", {}];

  const ids = pairs.map((p) => p.pair);
  if (ids.some((i) => !isStrictInt(i))) return ["INCONCLUSIVE", "Missing or duplicate pair number.", {}];
  const sortedIds = [...(ids as number[])].sort((a, b) => a - b);
  for (let i = 0; i < sortedIds.length; i++) {
    if (sortedIds[i] !== i + 1) return ["INCONCLUSIVE", "Missing or duplicate pair number.", {}];
  }
  if (!isStrictInt(report.format_version) || report.format_version !== 1) {
    return ["INCONCLUSIVE", "Unsupported report format.", {}];
  }
  if (!isPlainObject(report.settings)) return ["INCONCLUSIVE", "Missing settings.", {}];
  const settings = report.settings;
  if (settings.correctness_checked !== true) {
    return ["INCONCLUSIVE", "Missing confirmation of correctness checks.", {}];
  }
  if (!isStrictInt(settings.pairs) || settings.pairs !== pairs.length) {
    return ["INCONCLUSIVE", "Incomplete report.", {}];
  }
  const n = settings.queries_per_run;
  if (!isStrictInt(n) || n < 1) return ["INCONCLUSIVE", "Incomplete sample.", {}];

  for (const p of pairs) {
    const a = p.scan;
    const b = p.indexed;
    if (!isPlainObject(a) || !isPlainObject(b)) return ["INCONCLUSIVE", "Missing arm.", {}];
    if (!isStrictInt(a.queries) || a.queries !== n || !isStrictInt(b.queries) || b.queries !== n) {
      return ["INCONCLUSIVE", "Incomplete sample.", {}];
    }
    for (const [label, arm] of [
      ["scan", a],
      ["indexed", b],
    ] as const) {
      if (arm.arm !== label) return ["INCONCLUSIVE", "Arm label mismatch.", {}];
      if (typeof arm.result_digest !== "string" || !/^[0-9a-f]{64}$/.test(arm.result_digest)) {
        return ["INCONCLUSIVE", "Invalid result digest.", {}];
      }
      if (!isStrictNum(arm.p95_us) || !isStrictNum(arm.throughput_per_s)) {
        return ["INCONCLUSIVE", "Expected numeric measurements.", {}];
      }
    }
    if (a.result_digest !== b.result_digest) {
      return ["REGRESSION", "The correctness oracle failed in at least one pair.", {}];
    }
  }

  if (pairs.length < MIN_PAIRS) {
    return ["INCONCLUSIVE", `Need at least ${MIN_PAIRS} independent pairs; found ${pairs.length}.`, {}];
  }

  const p95Change: number[] = [];
  const throughputLoss: number[] = [];
  for (const pair of pairs) {
    const scan = pair.scan as Record<string, number>;
    const indexed = pair.indexed as Record<string, number>;
    const aP95 = scan.p95_us;
    const bP95 = indexed.p95_us;
    const aRate = scan.throughput_per_s;
    const bRate = indexed.throughput_per_s;
    if (!(aP95 > 0 && bP95 > 0 && aRate > 0 && bRate > 0)) {
      return ["INCONCLUSIVE", "Invalid or missing measurements: measurements must be positive.", {}];
    }
    const dp = (100.0 * (bP95 - aP95)) / aP95;
    const dt = (100.0 * (aRate - bRate)) / aRate;
    if (!Number.isFinite(dp) || !Number.isFinite(dt)) {
      return ["INCONCLUSIVE", "Invalid or missing measurements: nonfinite paired change.", {}];
    }
    p95Change.push(dp);
    throughputLoss.push(dt);
  }

  const p95Ci = meanInterval(p95Change)!;
  const throughputCi = meanInterval(throughputLoss)!;
  const intervals = { p95_change_percent: p95Ci, throughput_loss_percent: throughputCi };
  if (p95Ci[1] > MAX_P95_REGRESSION_PERCENT || throughputCi[1] > MAX_THROUGHPUT_LOSS_PERCENT) {
    return ["REGRESSION", "At least one interval is wholly beyond its adverse-change margin.", intervals];
  }
  if (p95Ci[2] <= MAX_P95_REGRESSION_PERCENT && throughputCi[2] <= MAX_THROUGHPUT_LOSS_PERCENT) {
    return ["PASS", "Both upper confidence bounds meet their non-inferiority margins.", intervals];
  }
  return ["INCONCLUSIVE", "At least one interval crosses its non-inferiority margin.", intervals];
}

if (import.meta.main) {
  const file = process.argv[2];
  if (!file) {
    console.error("usage: node gate.ts results.json");
    process.exit(2);
  }
  let report: unknown;
  try {
    report = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (err) {
    console.log(`INCONCLUSIVE: cannot read benchmark report: ${(err as Error).message}`);
    process.exit(2);
  }
  const [status, reason, intervals] = evaluate(report);
  console.log(`${status}: ${reason}`);
  for (const [name, iv] of Object.entries(intervals)) {
    if (iv) console.log(`  ${name}: mean ${iv[0].toFixed(2)}%, 95% CI [${iv[1].toFixed(2)}%, ${iv[2].toFixed(2)}%]`);
  }
  console.log("  Margins: p95 regression <= 5%; throughput loss <= 5%.");
  process.exit({ PASS: 0, REGRESSION: 1, INCONCLUSIVE: 2 }[status]);
}
