
<a id="sec-3-1"></a>

### 3.1. Count work and apply Little’s law

Draw a boundary. Work remaining equals initial work plus arrivals minus all departures, including cancellations and drops. If 1,000 jobs enter and 900 leave each second for a minute, 6,000 accumulate. A bounded queue rejects excess work or moves the wait upstream. Measure both sides.

The area under the in-system count $N(t)$ has units of job-seconds. A request that stays 80 ms contributes 0.08 job-seconds. You get the same area by summing each job’s time inside the observation window. In a stable system with finite long-run averages, the effect of the window edges becomes negligible. Divide the area by elapsed time to obtain [Little’s law](https://doi.org/10.1287/opre.9.3.383).

$$
L=\lambda W,\qquad L_q=\lambda W_q.
$$

$L$ is mean concurrent work (jobs), $\lambda$ the completed flow rate (jobs/s), and $W$ mean residence time (s); $L_q$ and $W_q$ count waiting work and mean wait, including zero waits. Use the same population throughout and a stable long-run flow. Little’s law needs no exponential assumption.

At 1,000 requests/s and 120 ms mean latency, about 120 requests are in flight on average. Substituting a 900 ms p99 gives 900, which does not estimate p99 concurrency.

At 650 database checkouts/s and 20 ms mean hold time, 13 connections are busy on average. A pool of 13 can still queue badly. Measure checkout wait separately. A network call inside the transaction that raises mean hold time to 100 ms increases demand to 65. Shortening the transaction may save more than enlarging the pool. Budget all instances, including overlapping releases, workers, and administrators.

In a closed population of $N$ users, each waits for a response for mean time $R$ and thinks for mean time $Z$ before the next request. Throughput is $X=N/(R+Z)$. Slower responses reduce offered load in this model. Chapter 20 explains how that affects tests.
