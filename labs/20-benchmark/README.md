# Profile and benchmark lab

This Python standard-library lab profiles a repeated in-memory catalog lookup, then compares a scan implementation with a dictionary index. It checks output equality and records per-run p95 latency, throughput, CPU time and index setup time. Each arm of each pair runs in a fresh Python process. The arm order is randomized within each pair.

Run from this directory:

```sh
python3 benchmark.py --profile --pairs 12 --queries 3000 --records 500 --seed 4817 --out results.json
python3 gate.py results.json
python3 -m unittest -v
```

`--profile` emits a deterministic `cProfile` report for a separate baseline run. It identifies Python call paths but is not a CPU sampling profile and its instrumented timings are not benchmark results. The measured harness reports the exact machine-dependent output; there is no timing-based pass/fail test in the unit suite.

The gate is a teaching example. It compares the paired per-run p95 percentage change and throughput loss using a two-sided 95% paired t interval. It assumes independent pairs and approximately normal paired differences, or a sufficiently large sample mean. It requires at least five pairs, uses a 5% allowed p95 regression and 5% allowed throughput loss, and treats correctness failure as a regression. For more than 30 degrees of freedom it uses the normal critical value 1.96 as an approximation. Increase the number of independent pairs for a real decision and investigate whether the assumptions fit.

Exit codes are `0` for pass, `1` for regression, and `2` for inconclusive or invalid input. CI should retain the JSON and profile as artifacts. The sample uses short, in-memory operations and a single host; its absolute timing is not a capacity claim for a web service, database or production machine. A production CI gate needs a stable dedicated runner, representative data and workload, and explicit handling for schedule drops, missing samples, host contamination and confirmed reruns.

## What a passing gate can miss

In a copy of `sample.json`, set `settings.correctness_checked` to false. Then try identical placeholder digests or a Boolean in a latency field. Each invalid report must be inconclusive (exit 2). Two different well-formed output digests indicate disagreement and fail the comparison (exit 1). Matching digests establish agreement for the tested inputs only. An independently specified expected answer can catch a bug shared by both implementations. Treat the input as a trusted harness report. Format checks cannot authenticate a fabricated run or detect every form of dependence between pairs.
