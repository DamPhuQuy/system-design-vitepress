
<a id="sec-23-7"></a>

### 23.7. Incident A. Why did database reads spike?

#### Brief for the investigator

A customer feed returns the latest 30 items for one tenant. The total arrival rate barely changed. A new importer changed which tenants receive fresh items. One engineer wants a faster disk. Another blames the connection pool. You have ten minutes to choose a reversible mitigation and one hour to defend a diagnosis.

The following counters are **invented incident evidence**. Each column covers 60 seconds on the same database host and volume. Count correct timely responses against the requests started in that window, after their deadlines close. Device counts cover every read completed in the window, including reads for a reporting job that shares the volume.

| Observation | Earlier | During incident |
|---|---:|---:|
| Feed requests started | 6,000 | 6,000 |
| Correct responses within 300 ms | 5,970 | 4,200 |
| Device reads completed | 24,000 | 174,000 |
| Bytes read, MiB | 375 | 1,359.375 |
| Sum of elapsed read times, seconds | 48 | 2,610 |
| API p99, ms | 180 | 980 |

The volume has an illustrative limit of 3,000 combined read and write operations/s and 125 MiB/s. The provider may count operations differently from the host. Write metrics are missing.

Before opening the fixture, calculate read IOPS, mean operation size, time per completed read and approximate mean outstanding reads in both windows. State the assumptions. Name three explanations that fit the symptoms. For each, request one measurement that could rule it out. Write a mitigation, a stop condition and a rollback trigger. Preserve tenant isolation, ordering and useful completions.

#### Reproduce a candidate mechanism

Use a fresh disposable PostgreSQL 16 database. Allow a few hundred MiB for the table, indexes and write-ahead log. Run the blocks in one `psql` session with autocommit on. Record the version, `SHOW shared_buffers`, `SHOW block_size` and whether storage is memory-backed. This small fixture exercises query work. To claim device saturation you will also need matched storage measurements.

```sql
CREATE TABLE feed_io (
    id bigint PRIMARY KEY,
    tenant integer NOT NULL,
    body text NOT NULL
);
INSERT INTO feed_io
SELECT n, CASE WHEN n <= 120000 THEN n % 1000 ELSE 1000 + n % 100 END,
       repeat(md5(n::text), 8)
FROM generate_series(1, 180000) AS g(n);
VACUUM (ANALYZE) feed_io;

PREPARE recent(int) AS
SELECT id, body FROM feed_io
WHERE tenant = $1 ORDER BY id DESC LIMIT 30;

EXPLAIN (ANALYZE, BUFFERS, TIMING OFF) EXECUTE recent(1000);
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF) EXECUTE recent(3);
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF) EXECUTE recent(3);
```

Save the two ordered result sets with `EXECUTE recent(1000)` and `EXECUTE recent(3)`. Remove timing and plan output when comparing results. Capture the scan, its conditions, rows visited or removed, loops, buffer counts and any spill. Compare the two executions for tenant 3. Explain any difference. If the result is already fast, investigate work per returned row anyway.

Choose **one** intervention. Predict what changes in the plan and which counter could stay high. Run both tenants again and verify the ordered IDs and bodies match. For a decision about release, repeat with the same offered rate and parameter mix, then include writes. Follow the arrival controls in [Chapter 21](#sd-21). Report useful completions, p99, timeouts, pool wait, write latency, extra storage and the cost of making the change. Keep the raw plans.

**Repeat the comparison.** The companion’s `23-postgres/plans.sql` combines this fixture, both plan modes in opposite orders and one index intervention. Run it once in a fresh disposable database as described in its README. It checks the ordered IDs and bodies for both tenants against a saved reference. For a blind investigation, choose your own intervention before opening the script. The [incident review](#answer-a) explains how to interpret the controls.

#### Collect evidence from three places

1. **Statement.** If [pg_stat_statements](https://www.postgresql.org/docs/16/pgstatstatements.html) is already enabled, take the following snapshot twice in separate short transactions. Match the same database, role, query ID and top-level flag. Use intervals without resets, entry replacement or a change in query identity. Divide changes in block counts by the change in calls when positive. Also rank by total change. A cheap query run far more often can dominate. Normalized statements merge parameter values, so compare representative tenant cohorts privately.
2. **Database.** Sample `pg_stat_activity` wait events while requests are slow. Compare temporary block writes, WAL production, checkpoint activity and vacuum timing. On PostgreSQL 16, [pg_stat_io](https://www.postgresql.org/docs/16/monitoring-stats.html) groups activity by backend type, object and context. It cannot attribute a read to a specific tenant or statement. Statistics can lag. Check timestamps and version-specific fields. If measuring I/O time, verify timing collection was enabled for the workload and consider its overhead.
3. **Storage.** Match timestamps to the correct device and provider volume. Compare reads, writes, throughput, queue depth, latency, throttle signals, burst credits where applicable and host limits. Avoid summing a logical volume and its underlying devices. A PostgreSQL shared-buffer miss can hit the OS page cache. Read-ahead, merging and splitting also change counts. Never clear host caches or reset shared statistics to make a graph easier to read.

```sql
SELECT clock_timestamp(), dbid, userid, queryid, toplevel, calls,
       total_exec_time, shared_blks_hit, shared_blks_read,
       temp_blks_read, temp_blks_written, wal_bytes
FROM pg_stat_statements
WHERE dbid = (SELECT oid FROM pg_database WHERE datname = current_database());
```

The optional snapshot requires the extension and adequate visibility. Without them, label the gap and use per-execution plans. See [PostgreSQL plan interpretation](https://www.postgresql.org/docs/16/using-explain.html), [Linux device accounting](https://docs.kernel.org/admin-guide/iostats.html) and [EBS operation sizing](https://docs.aws.amazon.com/ebs/latest/userguide/ebs-io-characteristics.html).

#### Transfer test

Start again in an empty database. Change the generator to `CASE WHEN n <= 120000 THEN n % 10 ELSE 10 + n % 4 END`. Replace tenant 1000 with 10. Repeat your intervention. Predict whether it will still help. Explain any change in plan choice. As a second challenge, suppose the query gets cheaper but the device queue stays long. Which evidence would justify spending money on storage now?

Pass when another person can reproduce your result from the inputs and plans, and you can explain exactly which part of the original incident remains unproven. A lower latency on one warm execution earns no capacity claim.

[Review incident A after your investigation](#answer-a)
