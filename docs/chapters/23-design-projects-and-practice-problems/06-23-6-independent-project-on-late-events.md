
<a id="sec-23-6"></a>

### 23.6. Independent project on late events

A platform tracks API usage across organizations. Each event carries `tenant_id`, `event_id`, `event_time`, `ingested_at`, and a nonnegative integer `units`. Clients may go offline, resend events, deliver them out of order, or mistakenly send different payloads under one ID. Operations needs near-live totals by minute. Reconciliation needs reproducible totals the next day. Draft a design before reading the worked solution.

#### Clarify what a total means

Which clock assigns an event to a minute? Who supplies timestamps, and how large can clock error be? Are different values for the same ID corrections or conflicts? Define the late submission deadline, who can correct data, and how consumers learn of corrections. Check whether retention permits a rebuild. Does the source expose sequence numbers or control totals that could reveal missing events? A destination count alone cannot prove completeness without a source expectation.

#### Choose semantics

Assume authenticated producers, timestamps normalized to UTC, and IDs unique within each tenant. Quarantine conflicting payloads. A legitimate correction arrives as a separately keyed adjustment linked to the original, with a rule for applying it once. One design keeps original usage nonnegative and gives adjustments a distinct signed delta field. Changing five units to three creates a minus-two adjustment assigned to the original usage window. Preserve the later approval time so a report can reproduce what was known at an earlier cutoff. Define whether a negative corrected total is admissible and how to handle an adjustment that arrives before its original. Each minute covers the half-open interval $[t,t+60\,\mathrm{s})$. An event exactly at the upper boundary belongs to the next minute.

For a tenant and window, sum `units` over distinct valid event IDs to get the unadjusted total. Version the adjustment policy too so a later run can reproduce the corrected total.

| ID | Event time | Arrival | Units | Decision |
|---|---|---|---:|---|
| A | 10:00:55 | 10:00:56 | 2 | Count in the 10:00 minute |
| B | 10:01:00 | 10:01:01 | 5 | Count in the 10:01 minute |
| A | 10:00:55 | 10:01:07 | 2 | Ignore duplicate |
| C | 10:00:40 | 10:03:10 | 3 | Revise 10:00 under the lateness policy |
| B | 10:01:00 | 10:04:00 | 7 | Quarantine the conflict and retain the earlier decision pending review |

At 10:02 the provisional total for 10:00 is 2. After C arrives, the observed total becomes 5. Grouping by processing minute would put C in 10:03 if processed on arrival. Store both timestamps so you can answer when usage occurred and when the platform learned of it.

#### Watermarks, triggers, and late data

A watermark states or estimates how far a source has progressed in event time. Its strength depends on the source guarantee. A trigger determines when to publish, perhaps every ten seconds or when the watermark passes a window's end. The allowed lateness policy determines how long to retain state and accept revisions.

Using the largest observed event time minus 60 seconds can fail when a device clock runs ahead or another device stays offline. If all partitions contribute, the slowest partition often limits the combined watermark. Marking a silent source idle can let others advance. Decide what to do when that source returns with older data. See [Akidau et al., The Dataflow Model](https://research.google/pubs/the-dataflow-model-a-practical-approach-to-balancing-correctness-latency-and-cost-in-massive-scale-unbounded-out-of-order-data-processing/) and the [Apache Beam Programming Guide](https://beam.apache.org/documentation/programming-guide/) on windows and triggers.

#### Start with a transaction

At moderate load, enforce uniqueness on tenant and event ID. Update the total in the same transaction only when inserting a new event. On duplicate keys, compare payloads and quarantine conflicts. A periodic job can recompute from the event ledger, compare against the aggregate table, and publish versioned corrections.

If a single aggregate row becomes a write bottleneck, maintain partial sums by ID group and combine them on read or in a batch. State the resulting delay. Sums combine directly. Adding local p99 values gives no valid global p99, and adding distinct-user counts overcounts people present in multiple groups.

#### Split processing only when you measure a limit

Ingestion, history storage, processing, and query serving can scale separately. A checkpoint records progress. If a worker writes output and dies before checkpointing, replay must be safe. If it checkpoints before the output is durable, it can skip work after restart. Commit both together where feasible. Otherwise use versioned output writes and durable deduplication.

When publishing a full replacement, consumers should replace older results by version. Give every incremental delta a separate ID. Adding a full snapshot as a delta counts prior work again.

#### Budget deduplication storage

At a steady 2,000 events/s, a 48-hour window can hold 345.6 million distinct IDs. At 32 bytes each, that takes about 11.06 GB before data structure overhead, indexes, metadata, and replicas. If clients can replay seven days of data, a 48-hour TTL leaves part of the contract uncovered. Keep durable keys in the original ledger or route expired events through reconciliation before counting them. Account for deletion obligations and retention from the outset.

#### Measure timeliness and correctness

Report ingestion lag $t_{\mathrm{ingest}}-t_{\mathrm{event}}$ with clock uncertainty, processing lag $t_{\mathrm{visible}}-t_{\mathrm{ingest}}$, replay and conflict rates, the share of windows revised, and discrepancies after finalization.

Given expected source IDs $S$ and destination IDs $D$ at the same cutoff, coverage is $|S\cap D|/|S|$ for nonempty $S$. Report unexpected IDs $D\setminus S$ and IDs with incorrect values separately. Two sets of equal size can be disjoint. Claim full coverage only when the expected source set is trustworthy.

#### Failure tests and acceptance criteria

Replay the entire table twice in different orders. If the first accepted valid value wins, use the durable ingestion order or a ledger of conflict decisions. Letting replay order decide can change B from 5 to 7.

Add a second tenant with its own A, replay an event after its deduplication key expires, and silence one partition. Verify that tenants remain isolated and old events never count again automatically. Readers must see how fresh the data is and whether a total is provisional or reconciled.
