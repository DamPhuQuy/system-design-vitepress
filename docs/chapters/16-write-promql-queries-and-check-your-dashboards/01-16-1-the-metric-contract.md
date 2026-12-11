
<a id="sec-16-1"></a>

### 16.1. The metric contract

The lab uses custom `tude_*` names. Emit these metrics or map your existing ones. Store seconds, bytes and fractions between zero and one. Convert units for display. Give routes a bounded vocabulary such as `enroll` and `open_pdf`. Scraping supplies `instance` and `job` labels. Query one environment at a time. In a shared store, filter cluster, namespace and environment in both numerator and denominator.

| Instrument | Update rule | Question |
|---|---|---|
| Counter `tude_http_requests_total{route,outcome}` | Increment once per completed attempt. Use `ok`, `business`, `error` or `timeout` | How fast do attempts finish and how many fail technically? |
| Gauge `tude_http_inflight{route}` | Increment on arrival and decrement in cleanup | How many requests are active? |
| Classic histogram `tude_http_duration_seconds{route,outcome}` | Record one duration for every attempt counted above, including known timeouts | How many meet the threshold and how long is the tail? |
| Gauge `tude_queue_oldest_timestamp_seconds{queue}` | Report the earliest enqueue timestamp still waiting, alongside depth | How old is the oldest waiting job? |
| Counter `tude_cache_lookups_total{result}` | Separate hits, misses and errors | Does the cache reduce origin load or hide failures? |

A cumulative counter can increase or stay flat until a reset. A gauge moves in either direction. A histogram tracks counts across ranges, total count and usually a sum. A summary can export client-side quantiles over a preset window. Those quantiles are hard to pool or recalculate over a different window.

A classic histogram exports cumulative bucket series by upper bound `le`. A native histogram stores the distribution in a histogram sample, uses different aggregation syntax and needs support throughout the pipeline. See the [histogram guide](https://prometheus.io/docs/practices/histograms/) and [naming and labeling practices](https://prometheus.io/docs/practices/naming/).

**Delta and cumulative data.** Read the [OTel metrics model](https://opentelemetry.io/docs/specs/otel/metrics/data-model/) before connecting exporters. Across three minutes, a source can report deltas of 10, 12 and 9 for disjoint intervals, or cumulative counts of 10, 22 and 31 since the same start. The total is 31. Summing the cumulative readings gives 63 because it counts the first minute three times. Lose the middle report and the final cumulative value still gives the total if the source never reset. You lose the minute breakdown. A lost delta requires another source to recover the missing count. A converter from delta to cumulative must maintain per-stream state and handle restarts and gaps.

Each stream needs a single logical writer. If two replicas alternate values of 103, 7, 108 and 12 under one identity, a receiver may infer false resets. Preserve instance identity until you handle resets and aggregate deliberately. Adding unbounded order IDs cannot fix writer identity. Also distinguish summing requests across workers from deduplicating two Prometheus servers scraping one worker.

**Sample quantiles.** Define the empirical quantile as the smallest value where the empirical cumulative distribution reaches $q$. Sort $N$ durations and take rank $\lceil qN\rceil$, counting from one. With 20 observations, p99 is simply the maximum. Some libraries interpolate between ranks. Record the convention when comparing benchmarks with dashboards. More representative requests can reduce sampling uncertainty. Narrower buckets can reduce uncertainty about a value's position within a bucket. Even a million observations in one wide bucket leave their exact latencies unknown.

Choose boundaries around decisions. For a 200 ms target and a 2 s timeout, include 0.2 and 2 seconds exactly and add resolution nearby. Suppose one population gives these cumulative increases over a window.

| Upper bound in seconds | 0.1 | 0.2 | 0.5 | 1 | +∞ |
|---|---:|---:|---:|---:|---:|
| Count at or below bound | 800 | 930 | 990 | 998 | 1,000 |

There are 60 observations in $0.2<t\le0.5$ seconds. Exactly 93% meet 200 ms. Rank 950 lies in that interval. For linear interpolation in an ordinary finite bucket, let $L,U$ be the bounds, $C_L,C_U$ the cumulative counts and $N$ the total. Then

$$
\widehat Q(q)=L+(U-L)\frac{qN-C_L}{C_U-C_L}.
$$

This gives $0.2+0.3(950-930)/60=0.3$ seconds. All 60 requests could also have taken close to 490 ms. The 300 ms estimate depends on how we assume values spread within the bucket. If the quantile falls in the final infinite bucket of a valid classic histogram with at least two buckets, Prometheus returns the preceding finite bound. A flat p99 exactly at that bound can signal insufficient resolution.
