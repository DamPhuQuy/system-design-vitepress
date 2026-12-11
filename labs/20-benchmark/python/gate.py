#!/usr/bin/env python3
"""Evaluate a paired non-inferiority gate from benchmark.py JSON."""

import json
import math
import re
import statistics
import sys
from pathlib import Path


# Two-sided 95% Student-t critical values, df 1..30; use the normal limit after 30.
T95 = [
    None, 12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262,
    2.228, 2.201, 2.179, 2.160, 2.145, 2.131, 2.120, 2.110, 2.101, 2.093,
    2.086, 2.080, 2.074, 2.069, 2.064, 2.060, 2.056, 2.052, 2.048, 2.045,
    2.042,
]
MIN_PAIRS = 5
MAX_P95_REGRESSION_PERCENT = 5.0
MAX_THROUGHPUT_LOSS_PERCENT = 5.0


def mean_interval(values):
    n = len(values)
    if n < MIN_PAIRS:
        return None
    mean = statistics.mean(values)
    sd = statistics.stdev(values)
    critical = T95[n - 1] if n - 1 < len(T95) else 1.96
    half_width = critical * sd / math.sqrt(n)
    return mean, mean - half_width, mean + half_width


def evaluate(report):
    if not isinstance(report, dict):
        return "INCONCLUSIVE", "Expected a report object.", {}
    pairs = report.get("pairs")
    if not isinstance(pairs, list) or not pairs:
        return "INCONCLUSIVE", "No paired runs are present.", {}
    if any(not isinstance(p, dict) for p in pairs):
        return "INCONCLUSIVE", "Invalid pair.", {}
    if any(p.get("correct") is False for p in pairs):
        return "REGRESSION", "Reported correctness failure.", {}
    if any(p.get("correct") is not True for p in pairs):
        return "INCONCLUSIVE", "Missing correctness evidence.", {}
    ids = [p.get("pair") for p in pairs]
    if any(type(i) is not int for i in ids) or sorted(ids) != list(range(1, len(pairs)+1)):
        return "INCONCLUSIVE", "Missing or duplicate pair number.", {}
    if type(report.get("format_version")) is not int or report["format_version"] != 1:
        return "INCONCLUSIVE", "Unsupported report format.", {}
    if "settings" not in report:
        return "INCONCLUSIVE", "Missing settings.", {}
    settings = report["settings"]
    if not isinstance(settings, dict) or settings.get("correctness_checked") is not True:
        return "INCONCLUSIVE", "Missing confirmation of correctness checks.", {}
    if type(settings.get("pairs")) is not int or settings["pairs"] != len(pairs):
        return "INCONCLUSIVE", "Incomplete report.", {}
    for p in pairs:
        a, b = p.get("scan"), p.get("indexed")
        if not isinstance(a, dict) or not isinstance(b, dict):
            return "INCONCLUSIVE", "Missing arm.", {}
        n = settings.get("queries_per_run")
        if type(n) is not int or n < 1 or any(type(x.get("queries")) is not int or x["queries"] != n for x in (a,b)):
            return "INCONCLUSIVE", "Incomplete sample.", {}
        for label, arm in (("scan", a), ("indexed", b)):
            if arm.get("arm") != label:
                return "INCONCLUSIVE", "Arm label mismatch.", {}
            digest = arm.get("result_digest")
            if not isinstance(digest, str) or not re.fullmatch(r"[0-9a-f]{64}", digest):
                return "INCONCLUSIVE", "Invalid result digest.", {}
            if any(type(arm.get(k)) not in (int, float) for k in ("p95_us","throughput_per_s")):
                return "INCONCLUSIVE", "Expected numeric measurements.", {}
        if a["result_digest"] != b["result_digest"]:
            return "REGRESSION", "The correctness oracle failed in at least one pair.", {}
    if len(pairs) < MIN_PAIRS:
        return "INCONCLUSIVE", f"Need at least {MIN_PAIRS} independent pairs; found {len(pairs)}.", {}
    try:
        p95_change = []
        throughput_loss = []
        for pair in pairs:
            a_p95 = float(pair["scan"]["p95_us"])
            b_p95 = float(pair["indexed"]["p95_us"])
            a_rate = float(pair["scan"]["throughput_per_s"])
            b_rate = float(pair["indexed"]["throughput_per_s"])
            if not all(math.isfinite(x) and x > 0 for x in (a_p95, b_p95, a_rate, b_rate)):
                raise ValueError("measurements must be positive")
            p95_change.append(100.0 * (b_p95 - a_p95) / a_p95)
            throughput_loss.append(100.0 * (a_rate - b_rate) / a_rate)
        if not all(math.isfinite(v) for v in p95_change + throughput_loss):
            raise ValueError("nonfinite paired change")
    except (KeyError, TypeError, ValueError, OverflowError) as exc:
        return "INCONCLUSIVE", f"Invalid or missing measurements: {exc}.", {}

    p95_ci = mean_interval(p95_change)
    throughput_ci = mean_interval(throughput_loss)
    intervals = {"p95_change_percent": p95_ci, "throughput_loss_percent": throughput_ci}
    margins = [MAX_P95_REGRESSION_PERCENT, MAX_THROUGHPUT_LOSS_PERCENT]
    checks = [(p95_ci, margins[0]), (throughput_ci, margins[1])]
    if any(ci[1] > margin for ci, margin in checks):
        return "REGRESSION", "At least one interval is wholly beyond its adverse-change margin.", intervals
    if all(ci[2] <= margin for ci, margin in checks):
        return "PASS", "Both upper confidence bounds meet their non-inferiority margins.", intervals
    return "INCONCLUSIVE", "At least one interval crosses its non-inferiority margin.", intervals


def main():
    if len(sys.argv) != 2:
        raise SystemExit("usage: python3 gate.py results.json")
    try:
        report = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        print(f"INCONCLUSIVE: cannot read benchmark report: {exc}")
        raise SystemExit(2)
    status, reason, intervals = evaluate(report)
    print(f"{status}: {reason}")
    for name, interval in intervals.items():
        if interval:
            print(f"  {name}: mean {interval[0]:.2f}%, 95% CI [{interval[1]:.2f}%, {interval[2]:.2f}%]")
    print("  Margins: p95 regression <= 5%; throughput loss <= 5%.")
    print("  Assumptions: independent pairs; approximately normal paired differences (or adequate large-sample approximation).")
    # Distinct codes let CI block promotion for a confirmed regression or request review on uncertainty.
    raise SystemExit({"PASS": 0, "REGRESSION": 1, "INCONCLUSIVE": 2}[status])


if __name__ == "__main__":
    main()
