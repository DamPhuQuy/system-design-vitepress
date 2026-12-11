
<a id="sec-9-4"></a>

### 9.4. Move one school to a new shard

Move school A while other schools stay online. Assume A can tolerate a brief write pause. At every stage, identify exactly who may accept writes.

1. Measure bytes to move, spare bandwidth, change rate, space for retained logs, and the allowed write pause. Check schemas, foreign keys, sequences, background jobs, and queries that bypass routing.
2. Use database support to tie a consistent snapshot to a log position. Retain all later changes for replay, including deletes. Starting capture after the copy can miss writes made during it.
3. Keep the source as write owner. Copy key ranges in the background, checkpoint progress, and throttle if the copy threatens the SLO. Replay changes in the required order. Retries must avoid duplicates and stale snapshot rows overwriting newer data.
4. At a common checkpoint, compare row counts, missing keys, range checksums over a canonical representation, and business invariants. Equal counts can hide different content. Compare a sample of reads on both sides without triggering side effects.
5. Block new source writes for A, drain in-flight transactions, record the final position, replay through it, and verify. Only then change the routing version and enable destination writes. The old source must reject stale workers and routers too.
6. Monitor the move. Before the first destination write, you can abort and reopen the source under the handoff protocol. After that write, switching back immediately risks loss. Fence writes again, reverse-sync and verify before reverting, or repair the destination in place. Retire the source only after observation and recovery checks.

A PostgreSQL replication slot can retain WAL while a consumer lags or disconnects. Monitor the oldest required position, free space, and estimated time to the limit. Define when to abort before the source runs out of disk. If required log records expire, restart from a consistent point. Document how to release the temporary slot once nothing depends on it.

Read [Logical Decoding Concepts](https://www.postgresql.org/docs/current/logicaldecoding-explanation.html) and check [logical replication restrictions](https://www.postgresql.org/docs/current/logical-replication-restrictions.html), especially DDL and sequences. For a MySQL implementation, compare the copy and traffic switch steps in [Vitess Reshard](https://vitess.io/docs/22.0/reference/vreplication/reshard/). If you write to two databases independently, design for one write to succeed while the other fails.

**Exercise.** Copy 120 GiB at 80 MiB/s. During the copy, the source generates changes at 12 MiB/s and the destination applies none. After the copy, it replays at 36 MiB/s. How long will the move take? Must writes stop throughout?

**Solution.** Copying takes $120\times1024/80=1536$ seconds. The backlog reaches $1536\times12=18432$ MiB, or 18 GiB. With the source still accepting writes, the net drain rate is $36-12=24$ MiB/s. Catch-up takes another 768 seconds. The ideal total is 2,304 seconds, or 38 minutes 24 seconds, before verification and handoff. The source can stay open through that long phase.

The actual pause depends on in-flight transactions, remaining backlog, verification, and routing. Suppose the write pause budget is 8 seconds and draining transactions, verification, and routing take 5 seconds. That leaves 3 seconds for replay. At 36 MiB/s, the backlog once writes have stopped must fit within $3\times36=108$ MiB. In practice, use a low replay rate observed in rehearsal, allow headroom, and practice aborting. The 18 GiB above measures changes in this exercise. A primary serving other schools needs a separate WAL disk budget.

If replay drops from 36 to 10 MiB/s, the destination cannot catch up while writes continue at 12 MiB/s. Reduce the load, increase replay capacity, or negotiate a longer pause.

**Self-check.** Draw the unsharded design. Identify one measurement that would rule it out, one invariant that keeps particular rows together, and one way to detect writes reaching the wrong owner after migration. If you cannot name the first measurement, keep the simpler design and record what would justify revisiting it.
