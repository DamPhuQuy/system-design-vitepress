
<a id="sec-27-4"></a>

### 27.4. Forecast capacity through loss and recovery

The difficult interval often begins when a dependency returns. New requests compete with accumulated work, cold caches, reconnects and delayed retries. A capacity plan needs a time axis.

Measure sustainable **useful** throughput under a named workload, latency objective and correctness test. Repeat with the busiest tenant, one unavailable zone and a cold cache. Inventory nonelastic limits such as database connections, a write leader, gateway quotas, outbound ports and provider request caps. Identify which limits take days to increase. See [Google’s worked system sizing approach](https://sre.google/workbook/non-abstract-design/).

**Worked launch.** Three zones each run four workers. One worker sustains 35 distinct completions/s at the chosen mix. A shared database sustains 300/s for this work after reserving capacity for unrelated traffic. Assume balanced routing and no other limit for the estimate.

| State | Worker ceiling | Effective ceiling with database | Margin at 250 new jobs/s |
|---|---:|---:|---:|
| All zones | 420/s | 300/s | 50/s |
| One zone gone | 280/s | 280/s | 30/s |
| One zone gone, one more worker draining | 245/s | 245/s | −5/s |

If the queue contains 9,000 jobs after a disruption, clearing it within 180 seconds while arrivals continue requires $250+9000/180=300$ useful completions/s. With a zone absent, the estimate is 300 **seconds** to drain at 30/s spare capacity. If one more worker leaves service to drain its existing work, new arrivals outpace completions and the queue grows. Even the healthy system has no margin against the recovery deadline. Replaying every failed attempt independently makes the estimate worse.

Options include deferring optional work that competes for the database, changing the launch schedule, increasing tested capacity or negotiating a different freshness target for noncritical jobs. Extra workers alone cannot exceed the database limit. For each proposal, predict time to effect, test a failure during rollout and measure the oldest job against its actual deadline. A queue can empty after many jobs missed their promise.

**Autoscaling exercise.** An abrupt step adds 100 jobs/s beyond current capacity. Detection, scheduling, startup and readiness take 90 seconds before extra capacity arrives. With no drops, roughly 9,000 jobs accumulate. To clear them in the following minute, provision 150/s *above the new arrival rate*. Verify the actual ramp, downstream limits and cost of a warm reserve. If callers expire after two seconds, waiting for this scale-up cannot save the first wave. Use pre-scaling, selective admission or a genuinely asynchronous contract.
