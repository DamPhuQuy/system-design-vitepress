
<a id="sec-20-2"></a>

### 20.2. Match arrivals to user behavior

In a **closed model**, each of $N$ virtual users waits an average of $R$ seconds for a response and then spends an average of $Z$ seconds thinking. With one operation per cycle, steady conditions, and negligible other work, $X=N/(R+Z)$. For 100 users and $Z=0$, increasing $R$ from 0.1 to 1 second drops throughput from 1,000 to 100/s. This suits a fixed population whose users wait before acting again.

In an **open model**, arrivals follow a schedule independent of completion times. New students may keep clicking Enroll even as the server slows. The generator needs enough capacity to maintain that schedule. A steady 1,000/s differs from 1,000 arrivals in the first 10 ms of every second. Preserve short bursts when modeling the midnight rush.

**Coordinated omission** occurs when measurement slows along with the service and misses delays that the intended workload would experience. Suppose one request should arrive every 10 ms and the server pauses for one second. A client waiting for each reply might record one slow request and miss nearly 100 intended arrivals. Even a microsecond-resolution histogram then describes the wrong workload. Schedule arrivals independently when the workload calls for it, and measure lag and drops. Corrections based on an assumed arrival interval can estimate missing observations, but cannot recreate contention from work never sent.

Compare [open and closed models in k6](https://grafana.com/docs/k6/latest/using-k6/scenarios/concepts/open-vs-closed/), [omission correction in HdrHistogram](https://github.com/HdrHistogram/HdrHistogram), and [rate limits and schedule lag in pgbench](https://www.postgresql.org/docs/current/pgbench.html). Check where each tool starts its latency clock.
