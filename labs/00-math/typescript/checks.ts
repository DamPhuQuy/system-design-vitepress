/** Recompute the 30 worked examples in Appendix A. Node 22+ TypeScript, no external packages. */
import assert from "node:assert/strict";

class Fraction {
  readonly num: bigint;
  readonly den: bigint;

  constructor(num: bigint | number, den: bigint | number = 1n) {
    let n = BigInt(num);
    let d = BigInt(den);
    if (d === 0n) throw new RangeError("zero denominator");
    if (d < 0n) {
      n = -n;
      d = -d;
    }
    const g = gcd(n < 0n ? -n : n, d);
    this.num = n / g;
    this.den = d / g;
  }

  add(o: Fraction): Fraction {
    return new Fraction(this.num * o.den + o.num * this.den, this.den * o.den);
  }
  sub(o: Fraction): Fraction {
    return new Fraction(this.num * o.den - o.num * this.den, this.den * o.den);
  }
  mul(o: Fraction): Fraction {
    return new Fraction(this.num * o.num, this.den * o.den);
  }
  div(o: Fraction): Fraction {
    return new Fraction(this.num * o.den, this.den * o.num);
  }
  toNumber(): number {
    return Number(this.num) / Number(this.den);
  }
}

function gcd(a: bigint, b: bigint): bigint {
  while (b !== 0n) {
    [a, b] = [b, a % b];
  }
  return a;
}

function isClose(a: number, b: number, relTol = 1e-7, absTol = 1e-9): boolean {
  if (a === b) return true;
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
  return Math.abs(a - b) <= Math.max(relTol * Math.max(Math.abs(a), Math.abs(b)), absTol);
}

function check(ch: number, value: number, expected: number, unit: string): void {
  if (!isClose(value, expected)) {
    throw new Error(`Mismatch ch=${ch}: got ${value}, expected ${expected}`);
  }
  console.log(`${String(ch).padStart(2)}  ${value.toFixed(5).padStart(12)}  ${unit}`);
}

function drain(backlog: number, fresh: number, capacity: number): number {
  if (Math.min(backlog, fresh, capacity) < 0) throw new RangeError("negative workload");
  if (backlog === 0) return 0;
  return capacity > fresh ? backlog / (capacity - fresh) : Infinity;
}

function allowance(
  total: number,
  target: Fraction,
  bad: number,
  unresolved: number,
): [number, number] {
  const tNum = target.toNumber();
  if (!(tNum >= 0 && tNum <= 1 && Math.min(bad, unresolved) >= 0 && bad + unresolved <= total)) {
    throw new RangeError("invalid population");
  }
  const oneMinus = new Fraction(1).sub(target);
  const prod = oneMinus.mul(new Fraction(total));
  const limit = Number(prod.num / prod.den);
  return [limit - bad - unresolved, limit - bad];
}

function main(): void {
  check(0, (14 + 6) / 10, 2, "average CPU cores");
  check(1, 975 / 1000, 0.975, "lower possible success");
  check(1, (975 + 15) / 1000, 0.99, "upper possible success");
  check(2, (6 * 0.6) / 0.009, 400, "actions/s under CPU target");
  check(3, 80 - Math.log(0.01) / 0.1, 126.05170186, "required service rate/s in M/M/1");
  check(4, (2 * 8) / 40, 0.4, "minimum transfer seconds");
  check(5, 24 + 2, 26, "hours of retry recognition");
  check(6, (5 - 1) * 90 - 320, 40, "spare useful requests/s");
  check(7, 1 - 600 / 30 / (12000 / 30), 0.95, "page visit reduction");
  check(8, drain(900, 25, 40), 60, "replica catch-up seconds");
  check(9, 0.18 * 5000 - 700, 200, "excess writes/s at hot owner");
  check(10, 1 - 300 / 2000, 0.85, "minimum hit fraction");
  check(11, (60 + 12000 / 300) / 0.8, 125, "attempts/s to meet deadline");
  check(12, (8 * 750 * 500 * 8) / 1e6, 24, "payload Mbit/s");
  check(13, 30 - 18, 12, "minutes of exposure");
  check(13, 60 + 5 - 30, 35, "minutes of interruption");
  check(14, 0.05 * 0.08 + 0.95 * 0.002, 0.0059, "aggregate error fraction");
  check(15, 1 - 0.98 ** 50, 0.6358303199, "chance of at least one trace");
  check(16, (1 + 9) / (10 + 990), 0.01, "fleet failure fraction");
  check(17, 9000 / (4 - 1.5), 3600, "seconds to reserve");
  const budgetShare = new Fraction(80).div(
    new Fraction(1).sub(new Fraction(999, 1000)).mul(new Fraction(1_000_000)),
  );
  check(18, budgetShare.toNumber(), 0.08, "budget share consumed");
  check(19, Math.ceil(Math.log(0.05) / Math.log1p(-0.01)), 299, "independent trials under stated risk");
  check(20, 1 - 160 / 200, 0.2, "latency reduction");
  check(21, 9120 / (10000 - 400), 0.95, "success per start");
  check(21, 9120 / 10000, 0.912, "success per scheduled action");
  check(22, (1000 * 180) / 900000, 0.2, "first cost per thousand");
  check(22, (1000 * 160) / 640000, 0.25, "second cost per thousand");
  check(23, 180 / 3 - 15, 45, "minutes before planned drain");
  check(24, Math.ceil((500 + 240000 / 900) / 0.9), 852, "whole attempts/s required");
  check(25, Math.floor((120 - 20) / 11), 9, "connections per Pod");
  check(26, 2 / 20, 0.1, "change fail rate");
  check(26, 4 / 20, 0.2, "deployment rework rate");
  check(27, 42 / ((50 * 9) / 60 - 1.5), 7, "weeks to labor payback");
  check(28, (2000 * 1.5) / 60, 50, "staff hours/month before upkeep");
  check(29, 75 / (75 + 20 + 5), 0.75, "timely fraction");
  check(29, 7 / 10, 0.7, "workflow recall");

  assert.equal(drain(1, 2, 2), Infinity);
  assert.equal(drain(0, 2, 2), 0);
  assert.deepEqual(allowance(2_400_000, new Fraction(999, 1000), 2140, 180), [80, 260]);
  assert.deepEqual(allowance(999, new Fraction(999, 1000), 1, 0), [-1, -1]);
  assert.ok(1 - 0.99 ** 298 < 0.95 && 0.95 <= 1 - 0.99 ** 299);
  console.log("All examples and boundary checks passed. Model assumptions still require evidence.");
}

main();
