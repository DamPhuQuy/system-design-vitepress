#!/usr/bin/env python3
"""Profile a repeated catalog lookup, then compare scan and indexed versions."""

import argparse
import cProfile
import hashlib
import json
import pstats
import random
import subprocess
import sys
import time
from pathlib import Path


def make_workload(record_count, query_count, seed):
    rng = random.Random(seed)
    records = [f"{i:06d}|Paper {i:06d}|campus-{i % 17}" for i in range(record_count)]
    hot_count = max(1, record_count // 10)
    hot = list(range(hot_count))
    keys = []
    for _ in range(query_count):
        if rng.random() < 0.8:
            keys.append(rng.choice(hot))
        else:
            # A small, known fraction of requests asks for a missing ID.
            keys.append(record_count + rng.randrange(max(1, record_count // 20)) if rng.random() < 0.05
                        else rng.randrange(record_count))
    return records, keys


def scan_lookup(records, wanted):
    for row in records:
        paper_id, title, campus = row.split("|", 2)
        if int(paper_id) == wanted:
            return paper_id, title, campus
    return None


def indexed_lookup(index, wanted):
    row = index.get(f"{wanted:06d}")
    if row is None:
        return None
    paper_id, title, campus = row.split("|", 2)
    return paper_id, title, campus


def nearest_rank(values, q):
    ordered = sorted(values)
    return ordered[max(0, (q * len(ordered) + 99) // 100 - 1)]


def run_arm(arm, records, keys):
    setup_start = time.perf_counter_ns()
    index = {row.split("|", 1)[0]: row for row in records} if arm == "indexed" else None
    setup_ms = (time.perf_counter_ns() - setup_start) / 1e6
    lookup = scan_lookup if arm == "scan" else indexed_lookup

    # Warm the selected path, then measure only the fixed request batch.
    for key in keys[:min(100, len(keys))]:
        lookup(records, key) if arm == "scan" else lookup(index, key)
    durations = []
    output = []
    wall_start = time.perf_counter_ns()
    cpu_start = time.process_time_ns()
    for key in keys:
        start = time.perf_counter_ns()
        result = lookup(records, key) if arm == "scan" else lookup(index, key)
        durations.append(time.perf_counter_ns() - start)
        output.append(result)
    cpu_ms = (time.process_time_ns() - cpu_start) / 1e6
    wall_ms = (time.perf_counter_ns() - wall_start) / 1e6
    return {
        "arm": arm,
        "queries": len(keys),
        "setup_ms": setup_ms,
        "p95_us": nearest_rank(durations, 95) / 1000,
        "throughput_per_s": len(keys) / (wall_ms / 1000),
        "cpu_ms": cpu_ms,
        "results": output,
    }


def worker(args):
    records, keys = make_workload(args.records, args.queries, args.seed)
    result = run_arm(args.worker, records, keys)
    # Parent and child use the same deterministic input; report compact correctness digest.
    encoded = json.dumps(result.pop("results"), separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    result["result_digest"] = hashlib.sha256(encoded).hexdigest()
    print(json.dumps(result, sort_keys=True))


def profile_scan(args):
    records, keys = make_workload(args.records, min(args.queries, 1000), args.seed)
    profiler = cProfile.Profile()
    profiler.enable()
    for key in keys:
        scan_lookup(records, key)
    profiler.disable()
    print("Baseline call profile (separate from timed runs; profiler overhead is excluded):")
    pstats.Stats(profiler, stream=sys.stdout).strip_dirs().sort_stats("cumulative").print_stats(10)


def launch_arm(script, arm, records, queries, seed):
    cmd = [sys.executable, str(script), "--worker", arm, "--records", str(records),
           "--queries", str(queries), "--seed", str(seed)]
    raw = subprocess.run(cmd, check=True, text=True, capture_output=True)
    return json.loads(raw.stdout)


def orchestrate(args):
    script = Path(__file__).resolve()
    if args.profile:
        profile_scan(args)
    rng = random.Random(args.seed + 991)
    pairs = []
    for pair in range(args.pairs):
        order = ["scan", "indexed"]
        rng.shuffle(order)
        arms = {}
        for arm in order:
            arms[arm] = launch_arm(script, arm, args.records, args.queries, args.seed + pair)
        if arms["scan"]["result_digest"] != arms["indexed"]["result_digest"]:
            raise SystemExit(f"correctness mismatch in pair {pair + 1}")
        pairs.append({"pair": pair + 1, "order": order, "scan": arms["scan"], "indexed": arms["indexed"],
                      "correct": True})
        print(f"pair {pair + 1}/{args.pairs}: order={order}; same results; "
              f"p95 {arms['scan']['p95_us']:.2f}→{arms['indexed']['p95_us']:.2f} us; "
              f"throughput {arms['scan']['throughput_per_s']:.0f}→{arms['indexed']['throughput_per_s']:.0f}/s")
    report = {
        "format_version": 1,
        "description": "Synthetic in-memory lookup; per-pair arms run in fresh child processes.",
        "settings": {"seed": args.seed, "pairs": args.pairs, "records": args.records, "queries_per_run": args.queries,
                     "python": sys.version, "record_shape": "id|title|campus", "hot_key_share": 0.8,
                     "correctness_checked": True},
        "pairs": pairs,
    }
    Path(args.out).write_text(json.dumps(report, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    print(f"wrote {args.out}")


def parse_args():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--profile", action="store_true", help="print a separate cProfile of the baseline path")
    parser.add_argument("--pairs", type=int, default=12, help="independent child-process pairs (default: 12)")
    parser.add_argument("--queries", type=int, default=3000, help="queries per arm in each pair")
    parser.add_argument("--records", type=int, default=500, help="catalog size")
    parser.add_argument("--seed", type=int, default=4817)
    parser.add_argument("--out", default="results.json")
    parser.add_argument("--worker", choices=["scan", "indexed"], help=argparse.SUPPRESS)
    args = parser.parse_args()
    if args.pairs < 1 or args.queries < 100 or args.records < 1:
        parser.error("pairs and records must be positive; queries must be at least 100")
    return args


if __name__ == "__main__":
    options = parse_args()
    if options.worker:
        worker(options)
    else:
        orchestrate(options)
