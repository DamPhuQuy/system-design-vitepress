
<a id="sec-17-4"></a>

### 17.4. What would rule out your diagnosis?

These simulated windows have equal duration and arrival load. Choose one more measurement before reading the diagnosis.

| Signal | Before deployment | After deployment |
|---|---:|---:|
| Enrollment p95 at proxy | 110 ms | 870 ms |
| Database CPU | 42% | 38% |
| Mean SQL execution time | 12 ms | 13 ms |
| Borrowed connections / pool limit | 7/20 | 20/20 |
| Requests waiting for the pool | 0 | 86 |
| Email service call p95 | 310 ms | 320 ms |

Requests are waiting for connections. Why are connections held so long? Low database CPU also fits lock waits. Compare old and new traces, instrument the interval from successful checkout to return, and inspect database transaction states.

Suppose the release sends synchronous email inside a transaction. Many sessions are idle in transaction. Email latency barely changed, but the new call site ties up connections while waiting. If the application returns the connection before calling email, reject this explanation. Check leaks, locks and holding-time distributions by route.

If migrations permit, roll back or disable the feature. Verify completions, p95, waiter counts and enrollment correctness. For reliable email delivery, persist the intent in the same transaction, send after commit and handle duplicates. If occasional missed mail is acceptable, consider a simpler solution. Repeat at the same load and with a prolonged email outage. Record the timeline, impact, evidence, unknowns, owner and regression test. Subtracting two separately measured p95 values cannot recover the p95 wait per request.

To test what you learned in Chapters 15 through 17, ask someone to introduce one unannounced fault in an isolated lab. They can slow a dependency, shrink the pool or interrupt trace export. Use dashboards, logs and traces to locate the failure. Give an alternative explanation and an observation that could disprove yours. Submit queries, windows, units, denominators, data gaps and evidence of recovery. If all you know is which panel turned red, revisit the measurement boundaries in Chapter 15.
