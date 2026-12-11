/** Unit tests for gate.ts. */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { evaluate } from "./gate.ts";

function makeReport(p95Changes: number[], throughputLosses: number[], correct = true) {
  const pairs = p95Changes.map((pChange, idx) => {
    const scanP95 = 100.0;
    const scanRate = 1000.0;
    return {
      pair: idx + 1,
      correct,
      scan: {
        arm: "scan",
        queries: 100,
        result_digest: "a".repeat(64),
        p95_us: scanP95,
        throughput_per_s: scanRate,
      },
      indexed: {
        arm: "indexed",
        queries: 100,
        result_digest: "a".repeat(64),
        p95_us: scanP95 * (1 + pChange / 100.0),
        throughput_per_s: scanRate * (1 - throughputLosses[idx] / 100.0),
      },
    };
  });
  return {
    format_version: 1,
    pairs,
    settings: { pairs: pairs.length, queries_per_run: 100, correctness_checked: true },
  };
}

test("unverified and malformed reports cannot pass", () => {
  const data: any = makeReport(Array(6).fill(0), Array(6).fill(0));
  data.settings.correctness_checked = false;
  assert.equal(evaluate(data)[0], "INCONCLUSIVE");
  delete data.settings;
  assert.equal(evaluate(data)[0], "INCONCLUSIVE");
  for (const [field, bad] of [
    ["result_digest", "unknown"],
    ["p95_us", true],
    ["throughput_per_s", "100"],
    ["p95_us", Infinity],
    ["p95_us", NaN],
    ["arm", "swapped"],
  ] as const) {
    const d: any = makeReport(Array(6).fill(0), Array(6).fill(0));
    d.pairs[0].scan[field] = bad;
    d.pairs[0].indexed[field] = bad;
    assert.equal(evaluate(d)[0], "INCONCLUSIVE");
  }
});

test("throughput loss", () => {
  assert.equal(evaluate(makeReport(Array(6).fill(0), Array(6).fill(10)))[0], "REGRESSION");
});

test("missing or invalid", () => {
  for (const [key, val] of [
    ["pair", 2],
    ["correct", null],
    ["scan", { p95_us: NaN, throughput_per_s: 1 }],
  ] as const) {
    const d: any = makeReport(Array(6).fill(0), Array(6).fill(0));
    d.pairs[0][key] = val;
    assert.equal(evaluate(d)[0], "INCONCLUSIVE");
  }
});

test("digest and count on sample.json", () => {
  const samplePath = path.resolve(import.meta.dirname, "..", "sample.json");
  const data = JSON.parse(fs.readFileSync(samplePath, "utf8"));
  data.pairs[0].scan.result_digest = "0".repeat(64);
  assert.equal(evaluate(data)[0], "REGRESSION");
  data.pairs[0].scan.queries = 0;
  assert.equal(evaluate(data)[0], "INCONCLUSIVE");
});

test("pass when intervals inside margins", () => {
  assert.equal(evaluate(makeReport([0, 1, 0, -1, 1, 0], [0, 1, -1, 0, 1, 0]))[0], "PASS");
});

test("regression when interval beyond latency margin", () => {
  assert.equal(evaluate(makeReport([9, 10, 11, 10, 9, 10], [0, 0, 0, 0, 0, 0]))[0], "REGRESSION");
});

test("inconclusive when interval crosses margin", () => {
  assert.equal(evaluate(makeReport([0, 2, 4, 6, 8, 10], [0, 0, 0, 0, 0, 0]))[0], "INCONCLUSIVE");
});

test("correctness failure is regression", () => {
  assert.equal(evaluate(makeReport([0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0], false))[0], "REGRESSION");
});

test("too few pairs is inconclusive", () => {
  assert.equal(evaluate(makeReport([0, 0, 0, 0], [0, 0, 0, 0]))[0], "INCONCLUSIVE");
});
