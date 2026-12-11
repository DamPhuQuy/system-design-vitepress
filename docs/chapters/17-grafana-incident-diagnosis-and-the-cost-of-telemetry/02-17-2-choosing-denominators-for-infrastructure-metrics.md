
<a id="sec-17-2"></a>

### 17.2. Choosing denominators for infrastructure metrics

These Linux queries assume [Node Exporter](https://prometheus.io/docs/guides/node-exporter/) exposes the relevant collectors. Check host, device and device layer to avoid double counting. In Docker, verify whether the exporter reads the host or container namespace. Use cgroup or cAdvisor metrics for individual container limits.

**CPU.** To estimate the percentage of time outside idle, averaged over logical CPUs per instance, use

```promql
100 * (1 - avg by (instance) (rate(node_cpu_seconds_total{mode="idle"}[5m])))
```

This includes modes such as I/O wait and steal. Separate modes, inspect individual cores and check runnable tasks, CPU pressure and throttling. One thread can saturate a core while an eight-core host shows only 12.5% overall.

For a container, $\Delta t_{CPU}/\Delta t_{wall}$ gives mean cores used. Divide by the quota in cores for relative usage when a quota exists. Throttled scheduling periods divided by all quota periods gives the fraction of periods that experienced throttling. A brief stall and a long stall each count once. To estimate time blocked, you need a duration measure.

**Memory.** Estimate host capacity pressure with `1 - node_memory_MemAvailable_bytes / node_memory_MemTotal_bytes`. The kernel can reclaim page cache. Inspect swap traffic, major faults, memory pressure, out-of-memory kills, resident set size (RSS), working set and cgroup limits. For the JVM, separate live heap after collection, native and direct buffers, thread stacks and the container limit. A healthy heap can coexist with a container OOM kill. Total pause time hides the longest individual pause.

Linux [Pressure Stall Information](https://docs.kernel.org/accounting/psi.html) measures time lost to resource pressure. Read `/proc/pressure/memory` or the equivalent [cgroup v2](https://docs.kernel.org/admin-guide/cgroup-v2.html) file where supported. For memory, `some` counts time with at least one stalled task and `full` counts time when all non-idle tasks stall together. The `total` field accumulates microseconds. Without resets, the stalled fraction over $\Delta t$ seconds is $\Delta total/(10^6\Delta t)$. An increase of 1,800,000 over 60 seconds means 3%. Do not multiply by waiting threads. Compare p99 and reclaim activity over the same interval and cgroup. To test a memory pressure hypothesis, reduce concurrency in the lab and measure again.

**Disk.** IOPS counts completed operations per second. Byte throughput equals IOPS times mean operation size for the same operations. To get mean block-layer read time, exclude periods with no completed reads.

```promql
rate(node_disk_read_time_seconds_total[5m])
/
(rate(node_disk_reads_completed_total[5m]) > 0)
```

Suppose cumulative read time rises by 24 s over ten elapsed seconds with 1,200 completions. That gives 120 IOPS and 20 ms per read. Overlap lets summed time exceed elapsed time. Under steady conditions and matching boundaries, Little's law gives an average of 2.4 reads in the system.

The [Linux I/O counters](https://docs.kernel.org/admin-guide/iostats.html) include waiting at the measured layer. If reads hang and none finish, the query loses its result precisely when you need it. Check outstanding I/O, write latency, fsync and volume IOPS limits. Device busy time alone tells you little about remaining SSD parallelism.

**Free space.** Track both available bytes and inodes. Given $F$ usable bytes after reserves and steady positive net growth $g$ bytes/s, time to the threshold is $F/g$ seconds. With 90 GB left and growth of 6 GB/day, expect about 15 days. WAL growth when a replica stops receiving can invalidate that forecast. Pair an absolute threshold with the trend and inspect cleanup schedules before extrapolating across cycles.

**Network.** For one direction, $u=8\Delta bytes/(\Delta t\,C)$, where $C$ is available capacity in bits/s in that direction. Compute transmit and receive separately on full duplex links. Avoid counting one packet on both physical and virtual interfaces. Check round-trip time, retransmissions, drops, connection errors, socket count, file descriptor limits and DNS/TLS timeouts. Retransmitted TCP segments divided by segments sent provide a warning signal. Estimating path loss directly from that fraction is unreliable. Compare useful application bytes with wire bytes to spot retries and inflated payloads.

**PostgreSQL.** Plot pool use against its limit, waiters, acquisition time, holding time, timeouts, long transactions, lock waits, deadlocks, WAL and replica lag. Separate waiting for a connection from holding it. With 20 connections continuously busy and a mean holding time of 200 ms, the ideal ceiling is about 100 acquisitions/s. This supports 100 operations/s only if each borrows once and nothing else limits throughput. Enlarging the pool can move contention into the database.

After configuring preload and the [pg_stat_statements extension](https://www.postgresql.org/docs/current/pgstatstatements.html), run this read-only query with appropriate privileges.

```sql
SELECT dbid, userid, queryid, calls, total_exec_time, mean_exec_time, rows
FROM pg_stat_statements
ORDER BY total_exec_time DESC
LIMIT 10;
```

The time fields accumulate milliseconds since the relevant statistics began. Take two snapshots with matching keys, including `toplevel` when relevant. Compute $\Delta total\_exec\_time/\Delta calls$ when calls increased and no reset or entry replacement occurred. Subtracting two means gives a different quantity.

A 5 ms query called 100,000 times accounts for 500 s, more than the 60 s from a two-second query called 30 times. Reducing aggregate work and rescuing a slow route may lead to different priorities. Inspect `pg_stat_activity`, `wait_event` and `pg_blocking_pids(pid)` during the incident. WAL lag in bytes and staleness experienced by readers measure different things.

**Cache and queues.** Compute hits divided by hits plus misses on actual lookups. Track bypasses and errors separately, alongside evictions, memory, latency and origin reads per miss. Even a 99% request hit rate can send most bytes to origin when large files always miss. Measure bytes served from cache divided by bytes requested at the same boundary.

For workers, separate deliveries from unique completed jobs. Track retries per job, backlog age, acceptance-to-completion time, dead jobs and duplicate side effects. An empty queue can mean the producer has failed.
