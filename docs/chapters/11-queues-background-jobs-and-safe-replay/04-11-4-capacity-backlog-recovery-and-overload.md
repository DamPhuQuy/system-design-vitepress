
<a id="sec-11-4"></a>

### 11.4. Capacity, backlog recovery and overload

Let $c$ be parallel processing slots and $s$ the mean seconds an attempt occupies a slot **at that concurrency**. With equivalent, continuously busy slots, capacity is approximately $C=c/s$ attempts/s. If jobs arrive at rate $\lambda$ and need an average of $a$ attempts with the same cost distribution, effective demand is $\lambda_e=a\lambda$. Long-run spare capacity requires $\rho=\lambda_e/C<1$. Sharing CPU, disk or a provider quota can increase $s$ as you add slots. For mixed work, $\sum_i\lambda_i E[S_{total,i}]$ gives mean slots demanded, including all attempts in the total slot time $S_{total,i}$ of a class $i$ job.

Check conservation before forecasting. Draw a boundary around queued work, delivered but unfinished jobs and jobs sleeping before retry. Let $N$ count distinct business jobs. Between two snapshots,

$$
N_{end}=N_{start}+A-F,
$$

where $A$ counts arrivals across the boundary and $F$ counts departures, including success, cancellation and terminal failure as defined by policy. Moving from ready to running or retry leaves the total unchanged. If the DLQ lies outside, dead-lettering is a departure and replay is an arrival. This identity holds even during a surge. A mismatch can reveal misaligned windows, lost data, double counting or a missed transition. Keep jobs, attempts and CPU-seconds in separate units.

With a constant conditional probability $p$ of needing another attempt and at most $m$ attempts including the first, the probability of reaching attempt $j$ is $p^{j-1}$. Summing gives $a=1+p+\cdots+p^{m-1}=(1-p^m)/(1-p)$ for $p<1$, and $a=m$ for $p=1$. At $p=0.2$ and $m=3$, expect 1.24 attempts/job. A workload that needed 85% of capacity for one attempt now needs about 105.4% at the same cost per attempt. During a prolonged outage, failures may be much more likely after a previous failure. Measure by attempt number and time. Include retry sleep in occupancy only if the worker holds a slot.

Over an interval $\Delta t$ with roughly constant rates, measure waiting work $Q$ in equivalent attempts. A fluid approximation gives

$$
Q(t+\Delta t)\approx\max(0,Q(t)+(\lambda_e-C)\Delta t),\qquad
t_{drain}\approx\frac{Q_0}{C-\lambda_e}\quad(C>\lambda_e).
$$

These are aggregate estimates. They do not predict p95. Under FIFO, a new job with $Q_0$ attempts ahead waits roughly $Q_0/C$ if you ignore residual work in service. Clearing the backlog while new work arrives takes longer. For long or uneven jobs, measure remaining service time, oldest age and delays by class.

Suppose each video takes five minutes, with 12 independent slots and no retries. Capacity is 2.4 videos/min. At four arrivals/min for 30 minutes, excess work grows by roughly 48 video equivalents. Arrivals then drop to 1.6/min. The backlog takes about 60 minutes to drain. A video arriving at the peak's end may wait about 20 minutes and take another five to process, even when the API returns 202 quickly.

To drain in 15 minutes while accepting 1.6/min requires $C\ge1.6+48/15=4.8$ videos/min, or at least 24 slots if immediately available. Allow for startup, variability and bandwidth. With only 12 slots you might produce a low-resolution version first, limit admissions or show a realistic ready time.

*Backpressure* communicates limited capacity upstream. Bound worker concurrency to protect the database. Cap waiting work according to delay budgets, divide capacity fairly among schools and signal clients to retry when you cannot durably accept more. Unbounded queues turn overload into delay and storage costs. Account for every accepted job. Separate permanent data errors from transient failures, cap retry time and attempts, and quarantine failures with reasons. Fix the cause and throttle bulk replay.

**Exercise in a different workload.** Accounting wants 95% of ordinary reports within two minutes. Eight slots handling ten-second reports give $C=0.8$ reports/s. If all slots just started and 80 more reports wait ahead, a new report waits ten seconds for the current batch, then 100 seconds for ten more batches, then runs for ten seconds. That leaves no margin. If all eight slots just started 15-minute annual reports, even an empty waiting queue cannot save the deadline. Try reserving slots for short reports or splitting large ones into resumable pieces. Compare p95, overdue fractions and oldest job age for both classes. Strict priority can starve background work.

To autoscale, solve $C\ge\lambda_e+Q/T$ for enough slots to clear $Q$ in $T$ seconds. If startup takes $d<T$ seconds, forecast the backlog at that point using current capacity, then replace $T$ with $T-d$. Respect downstream limits. Adding workers to send 500 emails/s to a provider accepting 100/s can increase retries. [AWS describes ways to detect and isolate growing backlogs](https://aws.amazon.com/builders-library/avoiding-insurmountable-queue-backlogs/).
