/** Error budget policy decision checks in TypeScript. */
import assert from "node:assert/strict";

type BudgetResult = [string, [number, number] | null];

function decision(
  total: number,
  bad: number,
  unknown: number,
  forecast: number,
  reserve: number,
  blocked = false,
): BudgetResult {
  const values = [total, bad, unknown, forecast, reserve];
  if (values.some((v) => !Number.isInteger(v) || v < 0) || bad + unknown > total) {
    throw new RangeError("invalid counts");
  }
  if (total === 0) return [blocked ? "contain" : "no evidence", null];
  const limit = Math.floor(total / 1000);
  const low = limit - bad - unknown;
  const high = limit - bad;
  if (blocked) return ["contain", [low, high]];
  if (high <= 0 || high < forecast + reserve) return ["hold", [low, high]];
  if (low <= 0 || low < forecast + reserve) return ["resolve unknowns", [low, high]];
  return ["review limited rollout", [low, high]];
}

const n = 2_400_000;
assert.deepEqual(decision(n, 2140, 180, 60, 40), ["resolve unknowns", [80, 260]]);
assert.deepEqual(decision(n, 2140, 30, 60, 40), ["review limited rollout", [230, 260]]);
assert.deepEqual(decision(n, 2401, 0, 0, 0), ["hold", [-1, -1]]);
assert.equal(decision(n, 0, 0, 0, 0, true)[0], "contain");
assert.equal(decision(999, 0, 0, 0, 0)[0], "hold");
assert.equal(decision(0, 0, 0, 0, 0)[0], "no evidence");
assert.equal(decision(0, 0, 0, 0, 0, true)[0], "contain");
console.log("Seven policy checks passed.");
