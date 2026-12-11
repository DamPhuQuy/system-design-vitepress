
<a id="sec-17-3"></a>

### 17.3. Estimating telemetry costs and monitoring collection

Cardinality counts distinct label combinations. With $d$ labels taking $n_i$ values each, the upper bound at a given time is $\prod_{i=1}^d n_i$. Correlated labels can reduce the actual count. A classic histogram with $B$ finite bounds usually produces $B+3$ series per combination, including the infinite bucket, sum and count, before optional extras. With 30 routes, four outcomes, five instances and ten finite bounds, one metric family can produce $30\times4\times5\times13=7{,}800$ series. Student IDs and literal paths can make series count grow with traffic. Renamed pods increase distinct daily series even when the active count stays flat.

For $S$ stable series scraped every $h$ seconds, sample rate is $S/h$. At 15 s, the example produces 520 samples/s or 44,928,000/day. If compressed chunks measure two bytes per sample, those chunks alone take 89.86 MB/day or 2.70 GB per 30 days in decimal units. Budget for indexes, metadata, WAL, head memory, compaction, replicas and spare capacity. Native histogram samples have different costs. Consult the [Prometheus storage model](https://prometheus.io/docs/prometheus/latest/storage/) and measure disk and RAM under rising series churn. Hosted services may charge by active series or ingested samples.

With $r$ requests/s, $k$ log lines/request and $b$ serialized bytes/line, raw log volume is $86400rkb$ bytes/day. At 500 requests/s, two lines and 600 bytes each, expect 51.84 GB/day.

Assume one trace per request, retained fraction $p$, mean $s$ spans **per retained trace** and mean $b_s$ bytes per stored span. Daily volume is approximately $86400rpsb_s$. At the same load, keeping 5% with eight spans and 500 bytes each gives 8.64 GB/day. If the Collector makes the decision, inbound volume can be much larger. Account for background logs, transport compression, retention, replication, query scan volume, egress and staff time. Compare cost per 1,000 successful operations under equal load and comparable diagnostic coverage.

Measure instrumentation overhead by running matched groups with and without the signal. For baseline $x_0>0$, the relative change is $(x_1-x_0)/x_0$. Report absolute differences too. Going from 3 to 4 ms adds 33.3% or 1 ms. Compare CPU seconds per good operation, RAM, p99, throughput meeting the target, exported bytes and drops. Repeat with the telemetry backend unreachable. Bound queues, batches, timeouts, retries and persistent buffers where needed. Keep requests serving through diagnostic failures. Handle audit events with durability guarantees separately.

**Monitor the Collector.** Use its [internal telemetry](https://opentelemetry.io/docs/collector/internal-telemetry/) and [resilience guidance](https://opentelemetry.io/docs/collector/resiliency/) to track accepted, refused, sent, failed sends, failed enqueues, queue occupancy and capacity, RSS and restarts. Names vary by version and export path. Failed sends can succeed on retry. Subtracting sent from accepted ignores unfinished batches, filtering, sampling, fan-out and duplicate sends. For a single path with consistent units and no duplicates, reconcile counts using

$$
N_{in}+Q_{start}=N_{out}+N_{filtered}+N_{lost}+Q_{end}.
$$

Choose a boundary. Let $N_{in}$ count spans accepted during the interval and $N_{out}$ count unique spans acknowledged under the store's delivery contract. Include in-flight data, pending batches and queues in $Q$. Count deliberate discards after acceptance in $N_{filtered}$. If 10,000 enter, 300 were pending, 9,400 leave, 500 are filtered and 380 remain, the residual is 20. Call it loss only after ruling out timing differences, unit mismatches, duplicates and overlooked pending work. Reconcile refusals before acceptance from the SDK side. Ingestion acknowledgment may precede query visibility.

Send a test event with a known ID and verify query visibility by a deadline. `up == 0` finds a discovered target whose scrape failed. `absent_over_time(up{job="tude-api"}[5m])` detects total absence of the group over five minutes. If discovery loses one instance out of five, both checks may stay silent. Compare with an independent inventory. Send a heartbeat through the full alert path to a receiver outside the failure domain and test loss of VPS power in a lab. Track rule evaluation errors, notification delivery failures and silence expiration.
