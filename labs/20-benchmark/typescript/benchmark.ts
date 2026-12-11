/** Profile a repeated catalog lookup, then compare scan and indexed versions. */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeWorkload(recordCount: number, queryCount: number, seed: number): [string[], number[]] {
  const rng = mulberry32(seed);
  const records: string[] = [];
  for (let i = 0; i < recordCount; i++) {
    records.push(`${String(i).padStart(6, "0")}|Paper ${String(i).padStart(6, "0")}|campus-${i % 17}`);
  }
  const hotCount = Math.max(1, Math.floor(recordCount / 10));
  const keys: number[] = [];
  for (let q = 0; q < queryCount; q++) {
    if (rng() < 0.8) {
      keys.push(Math.floor(rng() * hotCount));
    } else if (rng() < 0.05) {
      keys.push(recordCount + Math.floor(rng() * Math.max(1, Math.floor(recordCount / 20))));
    } else {
      keys.push(Math.floor(rng() * recordCount));
    }
  }
  return [records, keys];
}

function scanLookup(records: string[], wanted: number): [string, string, string] | null {
  for (const row of records) {
    const i1 = row.indexOf("|");
    const i2 = row.indexOf("|", i1 + 1);
    const id = row.slice(0, i1);
    if (Number(id) === wanted) {
      return [id, row.slice(i1 + 1, i2), row.slice(i2 + 1)];
    }
  }
  return null;
}

function indexedLookup(index: Map<string, string>, wanted: number): [string, string, string] | null {
  const row = index.get(String(wanted).padStart(6, "0"));
  if (row === undefined) return null;
  const i1 = row.indexOf("|");
  const i2 = row.indexOf("|", i1 + 1);
  return [row.slice(0, i1), row.slice(i1 + 1, i2), row.slice(i2 + 1)];
}

function nearestRank(values: number[], q: number): number {
  const ordered = [...values].sort((a, b) => a - b);
  return ordered[Math.max(0, Math.floor((q * ordered.length + 99) / 100) - 1)];
}

function runArm(arm: string, records: string[], keys: number[]) {
  const setupStart = process.hrtime.bigint();
  const index = new Map<string, string>();
  if (arm === "indexed") {
    for (const row of records) index.set(row.slice(0, row.indexOf("|")), row);
  }
  const setupMs = Number(process.hrtime.bigint() - setupStart) / 1e6;

  for (const key of keys.slice(0, Math.min(100, keys.length))) {
    if (arm === "scan") scanLookup(records, key);
    else indexedLookup(index, key);
  }

  const durations: number[] = [];
  const results: Array<[string, string, string] | null> = [];
  const wallStart = process.hrtime.bigint();
  const cpuStart = process.cpuUsage();
  for (const key of keys) {
    const t0 = process.hrtime.bigint();
    const res = arm === "scan" ? scanLookup(records, key) : indexedLookup(index, key);
    durations.push(Number(process.hrtime.bigint() - t0));
    results.push(res);
  }
  const cpuDiff = process.cpuUsage(cpuStart);
  const cpuMs = (cpuDiff.user + cpuDiff.system) / 1e3;
  const wallMs = Math.max(1e-6, Number(process.hrtime.bigint() - wallStart) / 1e6);
  const digest = createHash("sha256").update(JSON.stringify(results)).digest("hex");

  return {
    arm,
    queries: keys.length,
    setup_ms: setupMs,
    p95_us: nearestRank(durations, 95) / 1000,
    throughput_per_s: keys.length / (wallMs / 1000),
    cpu_ms: cpuMs,
    result_digest: digest,
  };
}

function parseArgs(argv: string[]) {
  const opts = { pairs: 12, queries: 3000, records: 500, seed: 4817, out: "results.json", worker: "" };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--pairs") opts.pairs = Number(argv[++i]);
    else if (a === "--queries") opts.queries = Number(argv[++i]);
    else if (a === "--records") opts.records = Number(argv[++i]);
    else if (a === "--seed") opts.seed = Number(argv[++i]);
    else if (a === "--out") opts.out = argv[++i];
    else if (a === "--worker") opts.worker = argv[++i];
  }
  if (opts.pairs < 1 || opts.queries < 100 || opts.records < 1) {
    throw new Error("pairs and records must be positive; queries must be at least 100");
  }
  return opts;
}

const opts = parseArgs(process.argv.slice(2));
if (opts.worker) {
  const [records, keys] = makeWorkload(opts.records, opts.queries, opts.seed);
  console.log(JSON.stringify(runArm(opts.worker, records, keys)));
} else {
  const rng = mulberry32(opts.seed + 991);
  const pairs = [];
  for (let p = 0; p < opts.pairs; p++) {
    const order = rng() < 0.5 ? ["scan", "indexed"] : ["indexed", "scan"];
    const arms: Record<string, ReturnType<typeof runArm>> = {};
    for (const arm of order) {
      const raw = execFileSync(
        process.execPath,
        [
          import.meta.filename,
          "--worker",
          arm,
          "--records",
          String(opts.records),
          "--queries",
          String(opts.queries),
          "--seed",
          String(opts.seed + p),
        ],
        { encoding: "utf8" },
      );
      arms[arm] = JSON.parse(raw);
    }
    if (arms.scan.result_digest !== arms.indexed.result_digest) {
      throw new Error(`correctness mismatch in pair ${p + 1}`);
    }
    pairs.push({ pair: p + 1, order, scan: arms.scan, indexed: arms.indexed, correct: true });
    console.log(
      `pair ${p + 1}/${opts.pairs}: order=${JSON.stringify(order)}; same results; p95 ${arms.scan.p95_us.toFixed(2)}→${arms.indexed.p95_us.toFixed(2)} us; throughput ${arms.scan.throughput_per_s.toFixed(0)}→${arms.indexed.throughput_per_s.toFixed(0)}/s`,
    );
  }
  const report = {
    format_version: 1,
    description: "Synthetic in-memory lookup; per-pair arms run in fresh child processes.",
    settings: {
      seed: opts.seed,
      pairs: opts.pairs,
      records: opts.records,
      queries_per_run: opts.queries,
      node: process.version,
      record_shape: "id|title|campus",
      hot_key_share: 0.8,
      correctness_checked: true,
    },
    pairs,
  };
  fs.writeFileSync(opts.out, JSON.stringify(report, null, 2) + "\n", "utf8");
  console.log(`wrote ${opts.out}`);
}
