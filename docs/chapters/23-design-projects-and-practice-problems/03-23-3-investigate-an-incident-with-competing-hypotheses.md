
<a id="sec-23-3"></a>

### 23.3. Investigate an incident with competing hypotheses

Consider two hypothetical five-minute windows, both receiving 1,000 requests/s. After a deployment, API p99 rises from 180 to 920 ms. App CPU falls from 62% to 38%. SQL execution after connection acquisition still averages about 12 ms, but p95 pool wait jumps from 4 to 650 ms. All 30 connections are busy. The database shows many sessions `idle in transaction`. Someone suggests doubling the number of app instances.

1. **App CPU saturation.** Look for runnable work waiting for CPU, quota throttling, and higher CPU demand. A low cluster average can hide a single hot core. Inspect individual instances.
2. **Slow SQL.** Inspect lock waits, execution plans, SQL percentiles, and statement traces. A 12 ms mean can hide a rare slow query. If the database is waiting for the client inside a transaction, inspect the span between statements.
3. **An external call inside a transaction.** The new version might hold connections longer even though SQL stays fast. Measure from checkout to release. At 500 checkouts/s, increasing mean hold time from 30 to 90 ms raises average demand from 15 to 45 connections at that rate. A pool of 30 cannot sustain it. The 45 is projected demand. Verify the actual completion rate and number waiting.
4. **Mitigation.** Roll back if compatible, or disable the branch that makes the external call. Check the database budget before enlarging pools across all instances. Compare against a control group and verify that the backlog drains.
5. **Repair and regression test.** Move external work outside the transaction if the invariant allows it, or record the intent in an outbox. Crash the process in the new gap between steps. Verify p99, goodput, state discrepancies, and connection hold times. Keep the failing case as a regression test.

An unchanged hold-time distribution in a representative sample and no external calls during checkout would weaken the third hypothesis. Check for leaked connections, traffic imbalance, and slow physical connection establishment. One matching trace cannot establish how widespread a cause is.
