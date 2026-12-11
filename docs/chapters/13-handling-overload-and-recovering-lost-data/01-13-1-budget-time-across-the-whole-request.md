
<a id="sec-13-1"></a>

### 13.1. Budget time across the whole request

A **timeout** limits how long a caller waits for one operation. A **deadline** says when the whole job must finish. Within a process, measure elapsed time with a monotonic clock so wall clock adjustments cannot change the result. Across machines, use the protocol's deadline propagation mechanism or pass the remaining duration and account for time in transit. A raw monotonic timestamp from one machine has no portable meaning on another.

Suppose a request has 700 ms left after the gateway. Reserve 70 ms to build and send the response and 80 ms for variation. That leaves 550 ms. Waiting for a connection and checking permissions take 160 ms, leaving at most 390 ms for the next call. The downstream service has a 250 ms cap, so give it 250 ms. If that attempt times out and the caller waits 60 ms before retrying, only 80 ms remain. Skip the retry if it needs at least 100 ms.

$$
t_{call}=\max(0,\min(t_{cap},D-now-t_{reserve}))
$$

Use the same clock for $D$ and $now$ and the same time unit throughout. If the result is zero, stop before allocating resources. Check which phases the library covers. DNS, TCP setup, TLS, pool waits, individual reads, and total elapsed time may have separate limits. A peer that sends one byte at regular intervals can keep a connection open indefinitely while meeting every read timeout.

Estimate the cap from the dependency's latency distribution under comparable load. If you can tolerate cutting off about 0.1% of healthy calls, p99.9 is a starting point given a large, representative sample. Measure cold connections during deployment separately. If p99.9 exceeds the budget, shorten the critical path, defer work where the contract permits, or revisit the target. The sum of the phase p99 values generally differs from the end-to-end p99.

**Timeouts censor the sample.** With a 200 ms timeout, the successful requests omit the long tail. If 300 of 10,000 calls time out, you know only that those 300 did not finish for the caller in time. The remaining 9,700 cannot tell you the p99 completion time without the cutoff. Run an isolated test with a longer observation period and bounded concurrency. Compare traces on both sides and report the censored fraction. Apply a server cap even when the client supplies a deadline. The [gRPC deadline guide](https://grpc.io/docs/guides/deadlines/) explains how forwarding accounts for elapsed time and when the application must stop work.

A client cancellation can leave a SQL query running. Propagate cancellation to I/O that supports it, bound lock waits and statement execution, and release pooled connections on every exit path. Count work that continues after the caller leaves. If the response disappears around commit time, the write outcome is **unknown** to the caller. Support lookup by a stable operation ID.
