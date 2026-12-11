
<a id="answer-a"></a>

### A. PostgreSQL reads

**Read the incident counters.** Reads rose from 400 to 2,900 operations/s. Mean size fell from 16 to 8 KiB. Read throughput rose from 6.25 to about 22.66 MiB/s. Mean time per completed read rose from 2 to 15 ms. Under approximately stationary flow with comparable boundaries and negligible window-edge effects, multiply completions/s by mean seconds per completion. The implied mean number of outstanding reads rose from 0.8 to 43.5. This includes time waiting and being served. It cannot identify where the queue sits. During rapid growth, inspect actual outstanding work as well.

The host is near a plausible operation limit. Provider counts, writes, host caps and unrelated work remain unknown. The evidence cannot establish throttling or assign the reads to the feed. Timely success fell from 99.5% to 70%. Keep this user measure visible while investigating.

| Candidate | Discriminating observation | First reversible action if supported |
|---|---|---|
| A different tenant mix increased pages examined per call | Same statement frequency, very different work across parameter values, spikes aligned to affected cohorts | Bound expensive feed concurrency per tenant and watch rejections and timely completions |
| A report spilled or displaced useful pages | Temporary writes, report timing or relation reads rise while feed plans stay similar | Pause or reschedule an interruptible report and compare matched intervals |
| Writers or maintenance compete for storage | WAL, checkpoint writes or maintenance reads rise with device waits | Smooth optional ingestion within its freshness budget and observe backlog age |
| Requests wait mainly for locks or connections | Blocker chains or long pool holds explain request time even when device latency recovers | Stop admitting the offending optional workload and identify the holder |

Undo a traffic restriction if useful completions fall further or the deferred workload approaches its deadline. Check more than one interval. Several causes can coexist. Adding connections can deepen an already long storage queue.

**Explain the fixture.** A backward primary-key scan sees newest IDs first. For tenant 3 it must pass all 60,000 recent rows belonging to other tenants before reaching even one match. The planner can estimate the total number of matching rows quite well and still underestimate how far it must scan to find the first 30. A tenant-leading [multicolumn B-tree](https://www.postgresql.org/docs/16/indexes-multicolumn.html) groups the desired rows and supplies their order.

```sql
CREATE INDEX feed_io_tenant_id ON feed_io (tenant, id DESC);
ANALYZE feed_io;
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF) EXECUTE recent(1000);
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF) EXECUTE recent(3);
SELECT pg_size_pretty(pg_relation_size('feed_io_tenant_id'));
```

In one PostgreSQL 16.2 run with 16 MiB of shared buffers, the old scan discarded 2,871 rows for tenant 1000 and 89,968 for tenant 3. Execution buffer accesses for tenant 3 were 3,829 on each baseline run. The split changed from 2,119 hits and 1,710 reads to 1,376 hits and 2,453 reads. After the change both plans used the tenant condition in the index. Each needed 33 execution buffer accesses. The extra index occupied 5,568 KiB. These measurements came from memory-backed storage.

Use the top execution node’s shared hits plus reads here. Adding child counts again double counts nested work. Exclude planning. Access counts can include repeated visits to a page. For multiple loops, PostgreSQL reports row and filter counts as per-loop averages, while buffer totals already accumulate. A read-only query can even write dirty buffers it evicts. None of these counts converts directly to physical IOPS.

**Release decision.** A successful experiment shows a mechanism that could explain part of the incident. Confirm its prevalence on the affected workload. Estimate space for the build, watch WAL and replica lag, and measure insert cost. The ordinary index build above can block writers. For a live change, study [concurrent builds](https://www.postgresql.org/docs/16/sql-createindex.html#SQL-CREATEINDEX-CONCURRENTLY), their extra scans, transaction restrictions and invalid-index cleanup. Set abort limits before deployment. Keep a tested way to revert the change if write latency or storage pressure violates the agreed budget.

**Transfer result.** In a separate run with the smaller tenant set, PostgreSQL kept the backward primary-key scan even after the new index existed. Tenant 3 still discarded 60,268 rows. With a higher estimated fraction of matching rows, the planner expected to find 30 quickly. It could not see the long gap at the newest end from that fraction alone. Your plan may differ. Compare estimates, actual order, parameter values and whether the application reuses a generic plan. Test an alternative on the copy, for example a tenant-ordered index scan that fetches only the 30 IDs before joining back for bodies. Verify the actual plan and order. If simpler changes fail, include write cost and maintenance in any proposal to change storage layout.

**Control a hidden variable.** Repeating a [prepared query in PostgreSQL 16](https://www.postgresql.org/docs/16/sql-prepare.html) can change whether the planner uses the supplied parameter. In automatic mode a parameterized query normally starts with five custom plans. PostgreSQL then compares estimated costs to decide whether to reuse a generic plan. A later timing change might therefore coincide with a planning change. Check the counters in [pg_prepared_statements](https://www.postgresql.org/docs/16/view-pg-prepared-statements.html) in the same session. On the original disposable fixture, compare both modes with the index and data held fixed.

```sql
BEGIN;
SET LOCAL plan_cache_mode = force_custom_plan;
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF) EXECUTE recent(3);
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF) EXECUTE recent(1000);
SET LOCAL plan_cache_mode = force_generic_plan;
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF) EXECUTE recent(3);
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF) EXECUTE recent(1000);
SELECT name, generic_plans, custom_plans
FROM pg_prepared_statements WHERE name = 'recent';
ROLLBACK;
```

Repeat in reverse order. Compare the actual scan and discarded rows before interpreting elapsed time. Identical plans and similar work weaken the plan-switch explanation for those parameters. A difference warrants checking how the application driver prepares statements and how long each connection lives. A session-local diagnostic override alone gives no reason to change every query on the server.

If useful work still stalls on a measured device limit, show the provider or host limit, the remaining essential I/O mix and a matched trial with more capacity. If the queue belongs to a different workload, isolate or reschedule it first. Buying throughput alone may leave a small-operation limit unchanged.

[Return to incident A](#sec-23-7)
