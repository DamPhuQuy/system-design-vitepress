
<a id="sec-21-2"></a>

### 21.2. Interpret a measured run

These local measurements used the fixture above, k6 2.4.0, 48 preallocated VUs, and a 40 ms delay. The generator and server shared a Linux environment. To reproduce this table, use `DURATION=15s` for **every** step in the order shown. Keep the same Python process running and pause about two seconds after each command finishes. Each step ran once. Scheduling boundaries can shift counts by one. The p95 column covers `http_req_duration` for requests actually sent.

| Scheduled/s | Sent | Dropped | HTTP p95 (ms) | Correct and under 200 ms by the script clock |
|---:|---:|---:|---:|---:|
| 20 | 301 | 0 | 41.27 | 301 |
| 60 | 901 | 0 | 41.03 | 901 |
| 90 | 1,350 | 0 | 42.14 | 1,350 |
| 120 | 1,532 | 268 | 482.33 | 104 |
| 60 after peak | 901 | 0 | 41.32 | 901 |

The `http_req_failed` rate was zero at all five steps. The 120/s step still failed the drop, latency, and usefulness thresholds. The useful fraction was $104/1532\approx6.79\%$ of requests sent and $104/1800\approx5.78\%$ of scheduled iterations. The 268 missed starts reflect a failure to keep pace. They never reached the server.

Two denominators answer different questions. Follow the cohort scheduled in those 15 seconds until completion and you get $104/15\approx6.93$ useful results per second of **scheduled arrivals**. Include the time spent draining after arrivals stop and the denominator grows. The rounded HTTP rate below implies a duration of $1532/99.05\approx15.47$ seconds, or roughly 6.72 useful results/s over the whole run. For the same reason, $1532/15>100$ is consistent with the ideal ceiling of 100 completions/s. Some work finished after the schedule ended.

Cross-check with Little's law. At this step k6 reported about 99.05 HTTP requests/s and a mean HTTP duration of 438.42 ms. Their product gives about 43.4 requests in the measured HTTP phase, close to the pool of 48 VUs. Each VU also spends time outside that phase. Queue growth and the final drain make this a rough estimate. Long waits may have exhausted the VUs. To challenge that explanation, raise only the VU limit within a safe range and measure semaphore waits and generator CPU. The last 60/s sample shows short-term recovery. A leak over several hours could still go undetected.

Why is there no obvious M/M/1 curve at 90/s? This fixture has four slots, nearly fixed holding times, and fairly regular arrivals. Chapter 3 explains how lower variability can reduce waiting. A single server with exponential service times would model a different experiment.

Try holding a slot for 20 ms on 95% of requests and 420 ms on the remaining 5%. The mean stays at 40 ms. Set a seed, record group counts, and repeat. Predict p99 and the effect on short requests first. The new holding-time variance is $0.95(20-40)^2+0.05(420-40)^2=7600$ ms², with a standard deviation of about 87.2 ms. Even with zero queueing, the modeled holding-time p99 is 420 ms. Several simultaneous long requests can delay short ones. Tag each group to distinguish service from waiting.

These brief runs establish a pass at 90/s and a failure at 120/s under the tested conditions. To estimate sustainable capacity, repeat longer runs between those rates, move the generator to a separate host, and inspect temperature, quotas, queues, and recovery. A real API needs its own sizing test.

#### Measure queueing directly in a new run

Copy the fixture to `fixture_timed.py`. Add `import sys` and replace only the `with slots` block inside `do_GET` with the indented fragment below. Each CSV line records Unix seconds just after release, wait time in ms, and time inside the processing section in ms. A monotonic clock measures durations. Use the Unix timestamp only to align approximately with external charts.

```python
        arrived = time.perf_counter_ns()
        with slots:
            entered = time.perf_counter_ns()
            time.sleep(delay)
            body = json.dumps({"id": 1, "title": "DSP"}).encode()
            leaving = time.perf_counter_ns()
        sys.stderr.write(
            f"{time.time():.6f},{(entered-arrived)/1e6:.3f},"
            f"{(leaving-entered)/1e6:.3f}\n"
        )
```

Stop the original fixture and run `python3 fixture_timed.py 2> timings.csv`. Use a fresh directory for each run to avoid overwriting data. Check for tracebacks mixed into stderr. Measurement begins after thread creation and HTTP request parsing and ends before the socket write. It misses TCP queueing, scheduling before handler entry, and response transfer. Synchronous stderr writes also cost time. Compare runs with and without logging and keep these results separate from the original table.

If waits rise while processing stays near 40 ms, you have direct evidence of semaphore contention. If both stay low while the client slows, inspect sockets, generator CPU, and time before handler entry. Subtracting processing p95 from HTTP p95 cannot recover wait p95 because the two ranks may refer to different requests. To follow individual requests across processes, log a correlation ID and keep it out of metric labels.
