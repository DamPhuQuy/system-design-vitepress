
<a id="sec-2-6"></a>

### 2.6. Budget for scaling delay

Measure time from load increase to usable capacity. Sampling, aggregation, decisions, provisioning, startup, readiness checks, and cache warming may overlap. Time the critical path.

Let $a(t)$ be admitted arrivals in jobs/s and $c(t)$ useful completions in jobs/s at time $t$ seconds; backlog $Q$ is measured in jobs. While work waits, backlog changes by $\int(a(t)-c(t))\,dt$ jobs. For roughly constant rates per interval, no abandonment, and enough buffer space,

$$
Q_{k+1}\approx\max(0,Q_k+(a_k-c_k)\Delta t).
$$

At 1,000 arrivals/s and 700 completions/s, a 40-second scaling delay adds 12,000 jobs. At the new capacity of 1,300/s, clearing them takes another 40 seconds. Under first-come, first-served scheduling (FCFS), a job behind those 12,000 waits about $12000/1300=9.23$ seconds. Later arrivals extend the drain time but join behind that job.

A 200 ms deadline makes much of that queue useless. Scale ahead of known bursts, cap concurrency, and define early rejection rules in Chapter 13. Count cancellations and verify that underlying work stops.

Would halving startup halve the backlog? Only if startup accounts for the whole delay, rates stay fixed, and the queue starts empty. Saving five seconds on a ten-second startup saves 1,500 jobs here.
