
<a id="sec-20-6"></a>

### 20.6. Profile, change one cause, and retest

A profile helps locate work. A benchmark tells you whether the change improved the service promise. Neither proves correctness. Use them in that order, and keep a counterexample that can show the optimization is wrong.

This lab uses a small in-memory catalog so it runs with Python's standard library. The deliberately slow version scans and parses rows until it finds a match or exhausts the catalog. `cProfile` should identify that path. The candidate builds an index once, then returns the same result for the same key. The measured comparison times local lookups and reports index-build time separately. It is a teaching fixture, not a capacity estimate for a database or network service.

#### A short diagnostic map

Start with the request boundary and a result that users care about. Then select evidence for the suspected resource. One graph rarely identifies a cause by itself.

| Evidence points to | Next measurement | A result that would weaken the diagnosis |
|---|---|---|
| CPU | CPU seconds per correct operation; a representative CPU profile or JFR hot-method view | CPU is mostly idle while wall time rises; the suspected method is not prominent in the affected path |
| Memory | Allocation rate and live-after-GC baseline, RSS, cgroup charge, reclaim/pressure, and limit events | Growth disappears after GC, is reclaimable file cache, or belongs to another process |
| Disk or file I/O | Read/write latency and bytes at the same device layer, queue depth, outstanding I/O, and the workload's file/SQL timings | Device waits are low while requests remain slow; the tested layer differs from the constrained layer |
| Database | Pool acquisition and hold time, SQL duration, query plan, rows/pages examined, lock waits, and replica/storage waits | The query is fast and connections are not held or awaited during the slow interval |
| Locks or queues | Wait duration by bounded resource/key class, queue age/depth, acquisition order, and active holders | The wait is not on the critical path or moving it leaves end-to-end latency unchanged |
| Garbage collection | Pause distribution, allocation rate, live heap after collection, and request latency aligned to GC events | The slowdown occurs without a pause or allocation change; post-GC live memory is stable |
| Network or remote dependency | DNS/connect/TLS, socket wait, retransmits, bytes, remote spans, and retry counts at both ends | The remote call is outside the critical path or end-to-end time rises before the request reaches it |

Do not infer “CPU bound” from a busy host alone, or “database bound” from a slow SQL mean. Separate CPU time from waiting, and include the resource's queue. A CPU sampling profile samples running stacks; a thread or wall-clock profile can expose time spent blocked. The lab's `cProfile` is deterministic call instrumentation, not a sampling profiler. It adds overhead and reports call-path cost under that instrumentation; use it to locate this synthetic scan, not to estimate production CPU share. A JFR recording may omit short stalls under its configured event threshold. Align the profile window with representative traffic and note the profiler settings and overhead. See Oracle's [JFR performance troubleshooting guide](https://docs.oracle.com/en/java/javase/21/troubleshoot/troubleshoot-performance-issues-using-jfr.html).

#### Run the catalog lab

From a shell, enter `20-benchmark/` and read its README. Run the following commands.

```sh
python3 benchmark.py --profile --pairs 12 --queries 3000 --out results.json
python3 gate.py results.json
python3 -m unittest -v
```

The profile run is separate because instrumentation changes execution cost. Python’s [cProfile](https://docs.python.org/3/library/profile.html) records call counts and timings. A hot call path can include waiting. The harness warms each implementation, randomizes A/B order within each pair, fixes the same input distribution, compares digests of the full output sequences, and records per-run p95, throughput and CPU time. It records index construction separately. The script writes its observed data to JSON; your numbers will depend on the machine and Python build.

Before running it, write down the prediction: the scan profile should put most lookup work in the scan/parser path; the index should preserve all results, improve lookup latency and increase throughput for this repeated-key workload. Predict a case where the index will not help: a one-off lookup after a cold start, a tiny catalog, or a workload whose time is dominated by remote I/O. If the profile points elsewhere, do not apply the proposed change just because the lab expects it.

Lookups within one arm share a process, runtime and machine state. Treat them as dependent observations. The harness therefore summarizes each run and compares paired runs, rather than claiming that thousands of individual requests are thousands of independent replications. Twelve pairs are only a demonstration; they are not a general sample-size recommendation. Repeat more independent launches if host/run variation is material. If long cycles such as GC or checkpointing dominate, make runs long enough to observe them. For a JVM microbenchmark, use a purpose-built harness such as [OpenJDK JMH](https://openjdk.org/projects/code-tools/jmh), and review its [dead-code elimination example](https://github.com/openjdk/jmh/blob/master/jmh-samples/src/main/java/org/openjdk/jmh/samples/JMHSample_08_DeadCode.java). A service load test and a microbenchmark answer different questions.

#### Interpret before accepting the optimization

Use one pair as the unit of comparison. Each arm runs in a fresh Python process. Compute two adverse changes per pair using [the paired formulas](#operating-math). Higher latency and lower throughput both give positive harm. The script estimates separate 95% intervals for mean harm. It uses Student’s t through 30 degrees of freedom and 1.96 beyond that as an approximation. These intervals assume independent pairs and an adequate normal approximation for the means. Shared host activity and outliers can undermine that assumption. The two intervals have no joint 95% guarantee.

The example allows 5% degradation in each metric. Choose margins before testing.

- **Regression.** A correctness mismatch stops the harness. On valid measurements, either lower bound above its margin also fails the decision.
- **Pass.** The outputs agree and both upper bounds are within their margins. A small slowdown could still pass.
- **Inconclusive.** Evidence is insufficient, or an interval straddles its margin without a decisive failure elsewhere. Check the raw pairs, fix the experiment and repeat.

**Test the decision code.** Copy the archived report and set `correctness_checked` to false. The gate must return inconclusive. Repeat with placeholder digests or a Boolean where a latency belongs. Two valid but unequal digests instead indicate an output mismatch. Even two equal digests can conceal a shared defect. Test the expected result independently, as in the [coupon investigation](#sec-23-9).

#### Read a real run, including the awkward pair

The companion includes `20-benchmark/sample.json` and `profile.txt`. Run `python3 gate.py sample.json` from that directory. This Linux run used Python 3.12, 500 unique records and 3,000 sequential lookups per arm in each of 12 pairs. The baseline stops at the first match. The candidate builds a dictionary once. The separate deterministic call profile recorded 70,182 string splits for 1,000 lookups. That identifies repeated parsing. The candidate also changes the search algorithm. To separate the two effects, add an arm that parses records once and still searches linearly.

| Median across 12 runs of each arm | Scan | Index |
|---|---:|---:|
| Within-run p95 | 46.08 μs | 0.926 μs |
| Completed lookups/s | 107,650 | 2,096,622 |
| Process CPU per timed batch | 27.84 ms | 1.43 ms |

The median index build took another 44.67 μs outside the timed loop. In pair one, indexed p95 reached 9.96 μs. Keep that pair. Inspect scheduling and repeat on a quieter host before attributing the spike to any cause. Including it, the script reports mean paired p95 change of −94.94% with an approximate interval from −99.50% to −90.39%. It passes both margins. Treat that interval cautiously given the skew. The ratio of the two displayed medians uses a different estimator. Submicrosecond measurements also include clock overhead. Batch timing includes bookkeeping that individual lookup timing excludes.

**Try to break the decision.** The harness compares digests of complete result sequences, including misses when sampled. Both paths could share a bug. Add a second row with the same key and a different title. The scan takes the first match and dictionary construction keeps the last. Specify uniqueness or conflict policy, enforce it and rerun. Then charge for cold starts, refreshes, stale reads and memory. A single cold lookup may spend more building the index than it saves. None of the timings here include HTTP, database calls or concurrent users.

#### Keep capacity search separate from A/B comparison

An optimization comparison asks whether A and B differ under one declared workload. Capacity search asks for the highest offered rate that sustains all acceptance criteria. Do not combine them by changing version and load at once.

1. Define the workload, deadline, error and correctness limits, maximum queue age/growth, duration and recovery criterion.
2. Find a known passing rate and a known failing rate with a coarse staircase or bounded search. Preserve every observation; non-monotonic behavior can occur with autoscaling, cache state or admission control.
3. Retest the boundary rates over longer, independent runs. Include a downward step to confirm recovery and, when required, a failed-instance condition.
4. Report the highest rate actually tested and passed under every criterion. Do not interpolate between points or call a test maximum a physical limit. Include the next lower and first failing tested rates, generator schedule/starts/drops, goodput, per-operation latency, errors, queue trend and uncertainty.

Latency and throughput are different outcomes. At light load, extra capacity may not change p95. Near saturation, a queue can make latency rise sharply while throughput stays flat. An optimization can lower p95 at fixed load without increasing capacity, or increase peak throughput while making the service slower at normal load. Plot latency and goodput against offered rate, and include resource and wait measurements to show where the bottleneck moved.

#### Decide whether a faster query buys capacity

Consider a **hypothetical** registration API. A trace implicates repeated scans. Query plans on a representative copy show many rows discarded per result. Try one composite index aligned with the filter and ordering. Keep the data snapshot, skew, offered arrivals, cache preparation, instance limits and write mix fixed. Check result identity and order. Verify fewer block reads per useful query and check write cost, locks, storage and replication lag. If waits still dominate, inspect pool time before tuning the index again.

Suppose each plateau lasts ten minutes. All scheduled starts run. Count unique correct completions within 300 ms against arrivals in the plateau after their deadlines close. Require at least 99% timely success, p95 ≤ 200 ms, no sustained queue growth and return to baseline within 60 seconds after load drops. Include timeouts as late. Each row below represents a separate run with a recovery step.

| Version | Offered/s | Good/s | p95 ms | Queue trend in jobs/s | Recovery s | Decision |
|---|---:|---:|---:|---:|---:|---|
| Scan | 300 | 299 | 165 | 0 | 25 | Pass |
| Scan | 400 | 370 | 430 | +18 | 140 | Fail |
| Index | 400 | 399 | 145 | 0 | 30 | Pass |
| Index | 500 | 496 | 188 | 0 | 50 | Pass |
| Index | 550 | 543 | 197 | +3 | 82 | Fail |

At 550/s the p95 passes while $543/550=98.73\%$ misses the success target. The growing queue adds about 1,800 jobs over the plateau. At 400/s both versions faced the same demand, so the latency comparison is meaningful. The largest tested passing rates are 300 and 500/s for the listed read criteria. The sparse steps cannot establish an exact capacity gain. Repeat both boundaries, narrow the gaps and test a lost instance. A release also needs a write-side limit. For example, stop expansion if write p99 crosses its agreed bound. Rehearse returning to the previous query path, verify backlog drain and plan any index removal under the database's locking rules.

#### Put a performance check in CI without making noise a release blocker

Use two levels. A quick CI smoke check validates the script, endpoint, oracle and metric collection with a small bounded workload. A scheduled or release-candidate benchmark uses a dedicated, stable runner and independent repetitions. Do not gate production releases on tight timing measurements from a shared runner with unknown neighbors.

Pin the executable revision, runtime, data snapshot/seed, host class and limits, workload mix, measurement boundary, warm-up, load schedule, telemetry settings, and benchmark version. Save raw observations and the profile as artifacts. Check the generator maintained its schedule and that the expected number of samples exists before evaluating a threshold. Keep correctness as a hard gate. Predeclare one primary performance measure and a practical margin; label other queries exploratory to avoid finding a “regression” by searching many metrics.

The gate should have three outcomes: pass, regression, or inconclusive. Missing data, dropped iterations, failed probes, a contaminated host, a version mismatch, insufficient independent runs, or an interval crossing either the latency or throughput decision margin is inconclusive. Rerun or investigate; do not silently turn missing evidence into a pass. Confirm a suspected regression on a clean runner or fresh block before stopping a release. A confirmed regression blocks promotion until the owner either fixes it or accepts a documented product trade-off. Keep the correctness suite, this performance guard, and a capacity test as distinct checks.

For each accepted performance change, preserve the baseline report, decision margin, observed interval, correctness evidence and rollback trigger. Revisit the guard when the workload, hardware, runtime, compiler, data shape or user deadline changes. The thresholds belong to the service contract, not to a convenient historical average.
