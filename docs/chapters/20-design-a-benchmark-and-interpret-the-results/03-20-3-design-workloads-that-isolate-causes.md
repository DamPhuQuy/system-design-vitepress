
<a id="sec-20-3"></a>

### 20.3. Design workloads that isolate causes

- A **smoke test** uses a few operations to check data, permissions, routes, the oracle, and telemetry. Investigate an unexpected 404 before adding load.
- A **load test** holds normal and expected peak traffic at the intended operation mix. A **stress test** steps up until latency rises sharply, requests time out, or the system becomes unstable. Step back down to check recovery at the same rates.
- A **spike test** changes traffic abruptly to expose cold starts, scaling delays, admission limits, and retries. A **soak test** spans repeated garbage collections, token refreshes, checkpoints, TTL expirations, or scheduled work. Compare post-GC memory baselines at equal load.
- A **volume test** grows the dataset at constant RPS to expose plan changes or a working set that exceeds RAM. A **failover test under load** checks remaining capacity and service guarantees after a component fails.

Match row counts, size distributions, key popularity, cache warmth, permissions, read/write mix, and session behavior. If 1% of documents receive 80% of views, uniform random IDs distort hit rates and contention. A single ID may exercise only the cache. Record the seed, revision, runtime flags, container limits, pool sizes, network region, TLS, connection reuse, telemetry sampling, background jobs, prices, and generator configuration. For sensitive workloads, generate synthetic data with comparable distributions.

Define when warm-up ends, for example after JIT activity, pool occupancy, and hit rate stabilize for three consecutive windows. Report cold starts separately if users experience them. If the system never settles, report that too. To isolate one change, repeat matched A/B runs, randomize AB or BA within pairs, and restore comparable starting conditions. Include measurements with production telemetry enabled.

#### Experimental units and confounding

Would increasing the database pool from 8 to 32 cut search p95? Running A on a busy machine in the morning and B on an idle machine at night confounds pool size with hardware and background load. Group both configurations in a *block* of comparable conditions, such as the same host and data snapshot over a short period. Randomize order within each block. Repeat across blocks representative of the intended environment. If A warms the cache for B, restore state or study warm caches separately.

A million requests sharing one GC pause still represent a single configuration assignment. If you change configuration only between JVM launches, your uncertainty estimate must reflect variation across launches. When measurements within one JVM are stable but JVMs differ widely, spend time on more independent launches. When long checkpoint cycles dominate variation within a run, extend each run. [Kalibera and Jones, ISMM 2013](https://doi.org/10.1145/2491894.2464160) discuss allocating repetitions where variation arises.

#### When two factors interact

The effect of a larger pool may depend on load. Repeat all four combinations in random order within each block. Suppose the means of the per-run p95 values, in milliseconds, look like this, with no errors or drops.

| Load | Pool of 8 | Pool of 32 | Change with larger pool |
|---|---:|---:|---:|
| 100/s | 70 | 65 | −5 |
| 500/s | 180 | 260 | +80 |

The difference between effects is $80-(-5)=85$ ms on the additive scale. This suggests an interaction. Compute that difference within each block and estimate uncertainty across independent blocks. Check whether pool waits fell while SQL time, lock waits, or I/O rose. A larger pool may have moved the queue downstream. If SQL time stayed flat, inspect connection hold times, application CPU, and the network. The table alone cannot identify the mechanism.

See NIST on [randomized blocks](https://www.itl.nist.gov/div898/handbook/pri/section3/pri332.htm) and [full factorial designs](https://www.itl.nist.gov/div898/handbook/pri/section3/pri333.htm). With $k$ binary factors you already have $2^k$ combinations before replication. Choose a few factors that could plausibly interact.

#### Sources of error

| Source | Example | Response |
|---|---|---|
| Sampling variation | p99 changes across runs | Add independent units and report an interval |
| Systematic measurement bias | An end-to-end claim excludes DNS | Change the boundary and cross-check clocks and counters |
| Selection bias | Only cache hits appear, or timeouts disappear | Restore the workload mix and record all outcomes |
| Limited generalizability | Lab data fits in RAM, production data is ten times larger | Vary working sets and confirm in a limited rollout |
| Instrumentation overhead | Synchronous trace export adds latency | Compare equal loads with measurement on and off. Use production settings for capacity claims |

A narrow interval can surround a biased measurement. Try an A/A test with two labels on the same version. If groups differ systematically, investigate generators, run order, data, and traffic assignment before interpreting A/B results.
