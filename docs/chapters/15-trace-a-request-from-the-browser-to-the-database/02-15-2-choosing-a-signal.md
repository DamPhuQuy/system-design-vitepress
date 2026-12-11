
<a id="sec-15-2"></a>

### 15.2. Choosing a signal

| Signal | What survives | Useful for | What you can lose |
|---|---|---|---|
| Metric | Numbers indexed by time and labels | Rates, trends and alerts across a service | Individual request details |
| Log or event | A timestamped record with context | Reasons, state transitions and specific cases | Links between events without IDs, records dropped under load |
| Trace | Spans with parent relationships or links | Following an operation across services and queues | Uninstrumented or unsampled branches |
| Profile | Cost by call stack, such as CPU, allocations, lock time or elapsed time | Finding expensive functions and paths | Individual request state and costs outside the chosen profile type |

A **span** describes a named operation in a trace, with start and end times. Attributes supply context, events mark points in time and status describes the outcome at that boundary. Use stable names such as `POST /classes/{id}/enrollments`, `db.pool.acquire` and `enrollment.reserve`. Record attempt number and a bounded outcome such as `reserved`, `full`, `conflict` or `timeout`. A full class can be a valid result under the contract, even if a sudden rise merits investigation. Keep business outcomes and technical errors separate.

The application might emit this JSON record once, where it has enough context to explain the result. An exception crossing three layers rarely needs three identical stack traces.

```json
{"ts":"2026-01-16T16:55:00.420Z","level":"WARN","service_name":"tude-api","version":"v42","event":"enrollment.finished","route":"enroll","outcome":"timeout","pool_wait_ms":363,"db_ms":18,"trace_id":"4bf92f3577b34da6a3ce929d0e0e4736","span_id":"00f067aa0ba902b7"}
```

Use UTC to correlate hosts and a monotonic clock for local durations. Wall clocks can jump. Clock skew can make a child span appear to start before its parent. Estimating one-way network delay requires a bound on synchronization error. For job age, one database can supply both the acceptance timestamp and the time of the check.

**Find the critical path.** After 20 ms, a request starts two branches together. A takes 300 ms and B takes 180 ms. The server waits for both, then spends 100 ms returning the result. Total time is $20+\max(300,180)+100=420$ ms. Cutting B to 30 ms saves nothing if scheduling and contention stay the same. Cutting A alone to 100 ms puts B on the critical path and brings the total to 300 ms. If both compete for connections, a faster B could shorten A too. Measure again.

To find time outside child spans, subtract the duration of the **union** of their intervals inside the parent from the parent duration. The remaining 120 ms might include scheduling delays, transfers and uninstrumented code. Use a CPU profile to measure CPU work. Width in a flame graph usually shows sample weight by stack. Horizontal position generally has no time meaning. A wide function can owe most of its cost to callees. Likewise, distinguish allocation rate from memory still live after garbage collection. For Java, record a Java Flight Recorder (JFR) session during the problem and compare pauses, locks, CPU and thread states. Consider continuous profiling with [Pyroscope](https://grafana.com/docs/pyroscope/latest/) if incidents are hard to reproduce or you frequently compare releases.

Read [Dapper, Sigelman et al., 2010](https://research.google/pubs/dapper-a-large-scale-distributed-systems-tracing-infrastructure/). How did shared library instrumentation and sampling help the authors deploy tracing widely? Find a failure both could miss. For instance, every HTTP and SQL call might succeed while the service assigns a document to the wrong class. Add a business check or reconcile records. A parent relationship shows context propagation. To attribute a delay to a span, find out who waited for it and test what happens when you change it.
