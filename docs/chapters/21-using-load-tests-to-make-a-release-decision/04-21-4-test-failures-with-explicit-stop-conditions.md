
<a id="sec-21-4"></a>

### 21.4. Test failures with explicit stop conditions

Start in isolation with disposable data. Record the baseline, limit the fault to one component, name who can stop the test, set automatic expiry, and document recovery and external verification. Stop immediately on incorrect data, impact outside the intended scope, loss of visibility, or a predefined error limit. Damage can persist after the fault ends. See [AWS FIS stop conditions](https://docs.aws.amazon.com/fis/latest/userguide/stop-conditions.html).

| Simulated fault | Hypothesis | Evidence to collect through recovery |
|---|---|---|
| An instance leaves with requests in flight | The load balancer stops new traffic after detection. Existing work completes or retries safely | Interruptions by second, duplicates, load distribution on surviving hosts |
| Simultaneous cache eviction | The database stays within limits as misses surge | Origin QPS, pool waits, reloads per key, time to restore hit rate |
| Worker stops for 60 seconds | Queued work survives and spare capacity clears it | Reconcile IDs, track oldest job age and drain time |
| Slow replica | Reads still meet the published read-after-write contract | Write a version, read via each path, and time visibility |
| Telemetry backend outage | The API keeps serving within resource limits | Lost measurements, buffer usage, catch-up time, independent alerts |
| Restore into an empty environment | Consistent data becomes available within RTO and RPO targets | Check marker transactions, access rights, matching files, queries, and user access paths |

**Recovery calculation.** A worker stops for exactly 60 seconds while 40 jobs/s arrive. Starting empty with no loss, the queue gains 2,400 jobs. On restart the worker completes 70 jobs/s sustainably. Net drain is 30 jobs/s, so the backlog clears after another 80 seconds, or 140 seconds from the interruption. If 70 counts attempts including failed retries, substitute the distinct completion rate. Individual jobs experience different delays. Check deadlines per job.

Define $t_0$ as first impact, $t_d$ as detection, $t_a$ as on-call acknowledgment, $t_m$ as mitigation, and $t_r$ as recovery under written criteria. Report $t_d-t_0$, $t_a-t_d$, $t_m-t_0$, $t_r-t_0$, and backlog clearance separately. Average across incidents only with consistent definitions. Include the median, tail, unresolved count, and impact. Estimate affected *user-minutes* as $\sum_j U_j\Delta t_j$, where $U_j$ is the mean number affected during interval $j$ of length $\Delta t_j$ minutes. A person can contribute across several intervals.
