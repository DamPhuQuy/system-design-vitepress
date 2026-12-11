
<a id="sec-15-3"></a>

### 15.3. Where OpenTelemetry fits

OpenTelemetry (OTel) provides APIs, SDKs, data conventions, the OTLP transport protocol and the Collector. Libraries call the API. The SDK handles recording, aggregation, sampling and export. Automatic instrumentation hooks into supported libraries for HTTP and JDBC spans or runtime metrics. You still need to instrument the point where TủĐề decides an enrollment succeeded. Check for duplicate spans if you use both an agent and framework integration.

A **resource** identifies the source through fields such as `service.name`, `service.version` and `deployment.environment.name`. The **instrumentation scope** identifies the library producing the data. **Attributes** describe a measurement or span. Before promoting an attribute to a metric label, check its number of distinct values and how fast they change. Prometheus names depend on the exporter and translation rules. Inspect the endpoint or series list before reusing a query.

```mermaid
flowchart TD
  A["API and worker"] -->|"OTLP"| C["OpenTelemetry Collector"]
  C -->|"Trace"| T["Tempo or Jaeger"]
  C -->|"Log"| L["Loki"]
  P["Prometheus"] -->|"Scrape"| A
  P -->|"Scrape"| N["Node exporter"]
  G["Grafana"] -->|"PromQL"| P
  G -->|"LogQL"| L
  G -->|"Trace"| T
```

Here Prometheus pulls application metrics while the Collector forwards logs and traces. You could send metrics over OTLP to the Collector and export them to a compatible store. Pick one primary route for each measurement to avoid duplicates.

**Check aggregation temporality at this boundary.** OTLP sums and histograms can be cumulative or delta. A Prometheus counter is cumulative over a process lifetime, and `rate()` handles observed counter resets. Convert delta points to cumulative form only in a component that keeps the required state, or preserve delta semantics in a backend that supports them. A converter that holds its accumulator only in memory can lose the baseline on restart. Keep successive points for one stream with the same state owner, or use a backend that handles the original temporality. For example, three 10-second delta points of 4, 5 and 6 requests mean 15 requests across 30 seconds. The mean rate is 0.5 requests/s across the three complete intervals. If the middle point disappears, only ten requests are observed across twenty covered seconds. The missing ten seconds remain unknown. Follow the [OTel metrics data model](https://opentelemetry.io/docs/specs/otel/metrics/data-model/) through the Collector and exporter, then test a restart and a missing interval.

Grafana queries sources, displays panels, links signals and can evaluate rules. Prometheus can also evaluate rules and send alerts to Alertmanager for grouping, routing and silencing. Give each rule one owner.

Consider Mimir when several teams need a shared metrics store at scale or long retention and can justify the cost. Grafana Alloy can collect from several sources. For one VPS, start with rotating JSON logs, Prometheus, Grafana and an off-host probe.

Across service boundaries, follow [W3C Trace Context](https://www.w3.org/TR/trace-context/) and [OTel context propagation](https://opentelemetry.io/docs/concepts/context-propagation/). The client injects `traceparent`. The server extracts the context and starts a span. In `00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01`, the fields give version, trace ID, parent ID and flags. A sampling flag cannot guarantee storage. Carry context through thread handoffs, message headers and consumers. Span links can represent a batch with several inputs or detached work that runs much later. Trace each retry as a separate attempt linked to the original operation.

External callers can forge context. Define trust boundaries, validate format, cap size and consider starting a linked trace at ingress. Never authorize by trace ID. Limit baggage keys because downstream services can receive them. Exclude tokens, cookies, email addresses, submissions, SQL parameters and signed URLs. Filter at the source and again before export. Keep durable, access-controlled audit records separate from sampled traces.

When adding instrumentation by hand, check four details.

1. Time HTTP until the response ends or the caller cancels. Returning a future may only finish scheduling the work. For streams, record time to first byte, connection lifetime, bytes and termination reason.
2. Give each attempt one completion path. Default the outcome to failure and increment inflight before handing off. Classify the result or exception. In cleanup or a completion callback that runs once, decrement inflight, observe duration, increment the counter and end the span. Preserve error behavior for the caller. Bound exporter blocking time. A killed process can still lose the final record.
3. Keep application outcomes distinct from protocol status. Under [HTTP span conventions](https://opentelemetry.io/docs/specs/semconv/http/http-spans/), a client and server can interpret the same 404 differently. Normalize route names, bound business attributes and inspect what the agent already emits. A higher layer can recover from an exception.
4. Distinguish when an event happened from when the collector observed it, as in the [OTel log model](https://opentelemetry.io/docs/specs/otel/logs/data-model/). Account for clock error when estimating collection lag. Preserve trace and span IDs in their designated fields. If the 10:00 chart still changes at 10:05, measure time from emission to query visibility before diagnosing a silent alert.

In an isolated run, send ten operations. Eight succeed immediately, one times out then succeeds on retry, and one receives a valid refusal. Assume the server sees all 11 attempts including the timeout, the process survives and no requests are outstanding at either end. Expect 11 duration observations, 11 counter increments, unchanged inflight, ten logical outcomes and nine durable changes if each success creates one change. Whether the timed-out operation meets the service indicator depends on its deadline. Repeat while losing only a response **after commit**. The server may report success twice. Count durable changes to catch duplicate writes.
