
<a id="sec-0-2"></a>

### 0.2. The math behind a measurement

[Part 0](#sd-0) · [Contents](#contents)

#### Specify the population first

Imagine 100 booking attempts in ten seconds. The server accepts 95, commits 90, and returns 88 confirmations before the clients give up. Assume each attempt represents a different eligible user action. Offered load is 10 attempts/s. Commit throughput is 9 bookings/s. Timely confirmation throughput is 8.8/s. A dashboard that divides 88 by 95 answers a different question from a user who divides 88 by 100. Once retries start, count attempts and distinct actions separately.

A **counter** accumulates events. Its increase divided by elapsed time gives a rate if you account for resets. A **gauge** records a level, such as active connections. A **histogram** counts observations in ranges. A five-minute rate can hide a one-second burst. A gauge sampled every minute can miss a short queue entirely.

Make the units cancel on paper. At 250 responses/s and 32 KiB per response, payload throughput is $250\times32\times1024=8{,}192{,}000$ bytes/s, or 65.536 Mbit/s before overhead. A KiB is 1,024 bytes. A kB is 1,000 bytes. A lowercase b in Mbit/s counts bits. Check what the provider bills and what your instrument counts.

| Symbol | Read it as | Example |
|---|---|---|
| $\Delta x$ | Final minus initial | 140 arrivals and 100 departures increase unfinished work by 40 if nothing else enters or leaves |
| $\sum_i x_i$ | Add contributions | Sum CPU seconds across requests |
| $\prod_i p_i$ | Multiply factors | Multiply successive conditional success probabilities |
| $\lceil x\rceil,\lfloor x\rfloor$ | Round up or down | Buy 4 whole workers for 3.1 workers of demand. Allow at most 3 failures if the budget is 3.1 |
| $\log_2 n$ | Number of doublings from 1 to $n$ | Ten doublings reach 1,024 |
| $e^x,\ln x$ | Natural exponential and its inverse | Solve $e^{-t/2}=0.05$ for $t=-2\ln(0.05)\approx5.99$ in the model’s time units |

A 10% monthly increase compounds. After six months $100(1.1)^6\approx177$. A failure rate falling from 2% to 1% drops one percentage point, or 50% relative to its original value. State which change you mean.

#### Average, spread and tail answer different questions

A random variable $X$ represents a measurement on a randomly selected event. Its expectation $E[X]$ is the population mean. For discrete outcomes, multiply each value by its probability and add. A representative sample estimates that mean with $\bar x=\sum_i x_i/n$. For groups, use $\sum_g n_g\bar x_g/\sum_g n_g$. Weight by the population you care about.

Suppose 990 reads take 10 ms each and 10 writes take 1,010 ms each. The mean across requests is 20 ms. The equal-weight mean across the two route means is 510 ms. Both calculations are correct. Only the first estimates time for a random request in this mix.

Sort the 1,000 durations. Under the nearest-rank convention, percentile $p$ is observation $\lceil pn\rceil$ counting from one, with $0<p\le1$. Here p99 is 10 ms and p99.9 is 1,010 ms. Every write is slow even though p99 looks fine. Libraries may interpolate. Record the convention, split by operation, and keep counts. To combine groups, merge raw observations or compatible histogram counts. Two p99 values discard too much information.

For $n>1$, sample variance and standard deviation are

$$
s^2=\frac{\sum_i(x_i-\bar x)^2}{n-1},\qquad s=\sqrt{s^2}.
$$

Estimating the mean fixes the sum of deviations at zero, leaving $n-1$ free deviations. Under independent, identically distributed sampling with finite variance, this denominator makes the variance estimate unbiased. Standard deviation has the original units. The coefficient of variation $s/\bar x$ compares relative spread for positive measurements with a meaningful zero. It becomes unstable near a zero mean.

The standard error of the mean estimates how much the **estimated mean** varies across samples. Under the same assumptions use $s/\sqrt n$. Four times as many independent observations roughly halve that uncertainty. Requests in one outage often move together. Repeat whole runs or analyze independent blocks before claiming precision. More samples from the wrong population leave bias intact.

#### Dependence changes the answer

For $P(A)>0$, $P(A\cap B)=P(A)P(B\mid A)$. Read the second factor as “among cases where A happened, how often did B happen?” Independence allows $P(B\mid A)=P(B)$. A shared power supply, credential, software release or upstream database can break that assumption.

Suppose each of two replicas is unavailable in 1% of intervals. Independence predicts both down in $0.01^2=0.0001$ of intervals. Now suppose B is down in 40% of intervals when A is down. Joint failure becomes $0.01\times0.40=0.004$, forty times larger. Marginal uptime alone cannot distinguish the two systems.

For ten independent calls each with a 1% chance of exceeding a deadline, the chance at least one exceeds it is $1-0.99^{10}\approx9.56\%$. This matters when all ten must finish. If you return the first valid answer, the completion rule changes. Draw that rule before choosing the formula.

An alert has a related trap. Out of 10,000 intervals, 10 contain an incident. A detector finds 9 and raises 100 false alarms. Recall is $9/10=90\%$. Precision is $9/109\approx8.26\%$. Most pages waste attention. Ask how often the event occurs before celebrating sensitivity.

#### Trace elapsed time without double counting

A browser waits 120 ms. Inside that interval the API spends 90 ms, including two database calls that run concurrently from milliseconds 10–50 and 20–70 on the API clock. The calls consume 90 ms of combined elapsed spans and cover 60 ms of wall time. Adding 90 to 120 would count nested time twice. The remaining 30 ms outside the API could include network, proxy waits and client work. A trace needs timestamps and parent relationships to distinguish them.

Use a monotonic clock for a local duration. Wall clocks can move after correction. Two hosts’ monotonic clocks have unrelated origins. Preserve wall timestamps for correlation and estimate clock uncertainty before inferring cross-host order. See [Python’s clock definitions](https://docs.python.org/3/library/time.html).

**Try it.** Reproduce the mixed workload above, then change one more request into a write.

```python
from math import ceil
from statistics import mean, stdev

for writes in (10, 11):
    xs = sorted([10] * (1000 - writes) + [1010] * writes)
    print(mean(xs), round(stdev(xs), 2), xs[ceil(.99 * len(xs)) - 1])
```

The mean increases by 1 ms. The p99 jumps by 1,000 ms because the rank crosses a boundary. Before investigating a regression, check the traffic mix. For models and exercises see [MIT 6.041SC](https://ocw.mit.edu/courses/6-041sc-probabilistic-systems-analysis-and-applied-probability-fall-2013/) and the [NIST handbook on percentiles](https://www.itl.nist.gov/div898/handbook/prc/section2/prc262.htm). Chapters [2](#sd-2), [3](#sd-3) and [20](#sd-20) apply these ideas to sizing, queues and experiments.
