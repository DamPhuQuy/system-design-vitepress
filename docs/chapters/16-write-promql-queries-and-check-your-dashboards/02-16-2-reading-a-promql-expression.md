
<a id="sec-16-2"></a>

### 16.2. Reading a PromQL expression

At each evaluation, `[5m]` looks back five minutes. The graph step sets the interval between evaluations. Adjacent points may share most of their data. Allow several scrapes per window, for example five minutes with a 15 s scrape interval. Grafana's `$__rate_interval` can help interactive panels if the scrape settings match. Use tested fixed windows for rules. See [PromQL functions](https://prometheus.io/docs/prometheus/latest/querying/functions/).

A series has a metric name, labels and samples over time. At time $t$, a simple selector returns an instant vector with at most one value per matching series, subject to lookback and staleness rules. The range vector `x[5m]` holds samples in $(t-5\,\mathrm{min},t]$. For each counter with sufficient data, usually at least two compatible samples, `rate` yields a rate. Then `sum by (route)` produces one value per route. Repeated evaluations draw a graph. See [query basics](https://prometheus.io/docs/prometheus/latest/querying/basics/) and [vector operators](https://prometheus.io/docs/prometheus/latest/querying/operators/).

Division pairs vector elements by labels. A numerator grouped by `route,instance` and a denominator grouped only by `route` may return nothing under default matching. For the overall route error fraction, aggregate both by route first. Use `on(route) group_left` only if each instance should share the route denominator. That gives each instance's contribution to the route error fraction. To measure each instance's own error fraction, retain `instance` on both sides.

Likewise, `quantile_over_time` on a sampled gauge gives each time sample equal weight, even with uneven spacing. Taking the p95 of minute-level p95 values cannot reconstruct the day's request p95.

For the completion rate in attempts per second by route, use

```promql
sum by (route) (rate(tude_http_requests_total[5m]))
```

`rate` estimates the average increase per second. It adjusts for visible resets and extrapolates to window edges. Apply it before pooling so one pod's reset stays visible. `increase(x[5m])` equals the corresponding rate times 300 and can be fractional. Work lost between scrapes may be unrecoverable. `irate` uses the last two samples and is noisy. For gauges such as inflight, read the value or use `max_over_time`. Applying counter logic to a falling gauge can create a false reset.

For the technical failure fraction, count each attempt once. If error series have never existed, the numerator may be empty despite traffic. Initialize required bounded combinations to zero where possible. The next query supplies zeros for observed routes only under an assumption of complete instrumentation.

```promql
(
  sum by (route) (rate(tude_http_requests_total{outcome=~"error|timeout"}[5m]))
  or on (route)
  (0 * sum by (route) (rate(tude_http_requests_total[5m])))
)
/
(sum by (route) (rate(tude_http_requests_total[5m])) > 0)
```

Without `bool`, the comparison `> 0` drops routes without traffic and preserves positive denominators. Show missing telemetry explicitly. Filling every gap with zero can make an outage look perfect. If the SLI counts logical operations or only eligible requests, instrument that boundary separately.

Mean duration by route is total duration divided by total count. Filter to positive denominators as above if needed.

```promql
sum by (route) (rate(tude_http_duration_seconds_sum[5m]))
/
sum by (route) (rate(tude_http_duration_seconds_count[5m]))
```

For successful response p95 in a classic histogram, pool matching bucket boundaries across instances and retain `le` until quantile estimation. Keep boundaries consistent across replicas during rolling deployments. Plot timeouts and all outcomes alongside this panel. Otherwise, the service may look faster as slow requests start failing.

```promql
histogram_quantile(
  0.95,
  sum by (route, le) (
    rate(tude_http_duration_seconds_bucket{outcome="ok"}[5m])
  )
)
```

With a native histogram under the same base name, use `histogram_quantile(0.95, sum by (route) (rate(tude_http_duration_seconds{outcome="ok"}[5m])))`. Check the type first. Never add two representations of the same observations.

To measure the fraction of attempts with a valid outcome within 200 ms, assume the contract accepts `business` and includes every attempt. The 0.2 bucket must exist. Filter outcomes in the numerator to measure the intersection directly. Initialize required numerator series and interpret only positive denominators. Multiplying the overall success and speed fractions assumes independence.

```promql
sum by (route) (
  rate(tude_http_duration_seconds_bucket{le="0.2",outcome=~"ok|business"}[5m])
)
/
sum by (route) (rate(tude_http_duration_seconds_count[5m]))
```

For oldest waiting age in seconds, assume one reporter per queue and identical labels on both gauges. An empty queue has no age. With independent partitions, compute age for each nonempty partition and take the maximum. If several replicas report the same global depth, summing them inflates the backlog.

```promql
(time() - tude_queue_oldest_timestamp_seconds)
and (tude_queue_depth > 0)
```

Negative age suggests clock skew or milliseconds in a seconds field. A low age despite long waits may mean workers already picked up the jobs and stalled. Track in-progress work, age since initial acceptance across retries and unfinished overdue jobs.
