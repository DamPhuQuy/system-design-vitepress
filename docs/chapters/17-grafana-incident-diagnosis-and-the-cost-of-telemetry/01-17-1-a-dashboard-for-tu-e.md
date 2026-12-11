
<a id="sec-17-1"></a>

### 17.1. A dashboard for TủĐề

For an incident where ordinary heap charts miss the growing allocation, investigate [the preview service](#sec-23-8).

1. Who is affected? Show successful exam opens, valid enrollment outcomes within deadline, absolute failures and an external probe. Include denominators. One failure in two attempts and 500 in 1,000 have the same rate.
2. How did load and response change? Use RED (rate, errors, duration) by route and version. Plot proxy arrivals, completions, inflight requests, errors, p50/p95/p99 and a latency heatmap. If arrivals rise while completions stay flat, check queues and rejections.
3. What resource is holding up work? Apply [Brendan Gregg's USE method](https://www.brendangregg.com/usemethod.html) to each resource. Track utilization, saturation (work waiting or unable to proceed immediately) and errors. A full pool with no waiters calls for a different response from one with 300.
4. Which individual case can you inspect? Follow an exemplar from a slow bucket to a trace. Select a span, open logs for its trace ID and compare with a fast trace on the same route, region and version. An exemplar links selected observations to context without putting a trace ID on every series. Enable support in the SDK, storage path and data source. A linked trace may have expired or been discarded.
5. Can you trust the readings? Show last update time, missing targets, export failure rate, Collector queues, dropped traces, rule evaluation status and the last test notification received.

Add Prometheus, Loki and Tempo as Grafana data sources if you run them. Use bounded route, environment and version variables. Set the unit to seconds for durations stored in seconds. Choose percent on a 0 to 1 scale for fractions, or 0 to 100 if the query already multiplies by 100. Check raw results in Explore before adding transformations. For a classic histogram heatmap, convert cumulative counts to counts per interval exactly once. Select the right histogram mode for the source and compare with the table in Chapter 16.

This LogQL example assumes Loki indexes `service_name` and the body contains the JSON from Chapter 15. Narrow the stream before parsing it. Filter `__error__` after the numeric comparison because conversion can also fail. Use a separate query for malformed records. See [LogQL filter semantics](https://grafana.com/docs/loki/latest/query/log_queries/).

```logql
{service_name="tude-api"} | json | event="enrollment.finished" | pool_wait_ms > 200 | __error__=""
```

In Tempo, try the TraceQL span filter `{ resource.service.name = "tude-api" && duration > 200ms }`. Widen the log search window if clocks differ. Map `service.name` to `service_name`, filter by trace ID and configure the return link from log to trace. See [Grafana trace-to-logs](https://grafana.com/docs/grafana/latest/datasources/tempo/configure-tempo-data-source/configure-trace-to-logs/) and [Loki cardinality](https://grafana.com/docs/loki/latest/get-started/labels/cardinality/).

Version dashboards, rules and data source definitions without secrets. Enforce query permissions at the store even when a dashboard hides a field.

Use the scrape and user journey panels in the [Chapter 21 lab](#sd-21). Pick a minute containing a known test event. Compare raw scrape and evaluation timestamps with the probe log. Change the display range from 15 minutes to 24 hours without changing the underlying data. If a short outage disappears, check query step, aggregation, rate window and how the panel connects gaps. Record the setting that changes your conclusion and the resolution needed to order the events.
