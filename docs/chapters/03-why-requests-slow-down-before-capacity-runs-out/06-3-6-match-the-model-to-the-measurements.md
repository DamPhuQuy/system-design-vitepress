
<a id="sec-3-6"></a>

### 3.6. Match the model to the measurements

Check arrival independence, rate stability, actual parallelism, job sizes, scheduling, and early departures. [Harchol-Balter’s practical queueing questions](https://www.cs.cmu.edu/~harchol/Papers/tmp/TeaPACS21.pdf) explain why even lightly used servers can be slow.

For a Poisson process, the count over time $t$ has mean and variance $\lambda t$. The probability of $n$ arrivals is $e^{-\lambda t}(\lambda t)^n/n!$, including $e^{-\lambda t}$ for zero. Compare the mean and variance of equal-width bins as a first check. Agreement cannot establish independence. Look for daily cycles, adjacent-bin correlation, retry bursts, and mixed regimes.

**Deriving the M/M/1 tail.** Independent Poisson arrivals see the time-average distribution of queue sizes (PASTA). Exponential service is memoryless, so the unfinished job has the same remaining-time distribution as a new job. An arrival seeing $n$ jobs therefore stays for the sum of $n+1$ independent exponential times. Its density for $t\ge0$ is $\mu e^{-\mu t}(\mu t)^n/n!$.

Multiply by $(1-\rho)\rho^n$ and sum over $n$. The series gives $e^{\rho\mu t}$, leaving density $(\mu-\lambda)e^{-(\mu-\lambda)t}$. Integrating yields the tail in 3.3. Waiting alone is zero with probability $1-\rho$ and has tail $P(W_q>t)=\rho e^{-(\mu-\lambda)t}$ for $t\ge0$.

**Why long jobs delay short ones.** A random observation is more likely to land inside a long job. During a service interval of length $s$, the remaining time falls from $s$ to zero. The triangle beneath it has area $s^2/2$.

For a stable, work-conserving FCFS M/G/1 queue, assume independent Poisson arrivals and independent, identically distributed service times with finite second moment. Then $\rho=\lambda E[S]<1$. The average residual service seen on arrival, including idle periods, is $\lambda E[S^2]/2$. Add service for jobs already waiting. Little’s law gives their mean count. Solving yields the exact Pollaczek–Khinchine mean.

$$
E[W_q]=\lambda E[S^2]/2+\lambda E[W_q]E[S],
\qquad
E[W_q]=\frac{\lambda E[S^2]}{2(1-\rho)}
=\frac{\rho}{1-\rho}\frac{1+c_s^2}{2}E[S].
$$

Kingman’s expression agrees here when $c_a=1$. Observing that coefficient alone cannot establish Poisson arrivals.

With fixed 10 ms service, $c_s=0$. At 80/s the mean wait is 20 ms and mean total is 30 ms. At 95/s the mean total is 105 ms. Exponential service gives totals of 50 and 200 ms. The formula gives no M/D/1 p99.

**How much can runs differ?** The original lab repeated the 95/s experiment for 20 seed pairs, keeping the same sample count and warm-up. For `j` from 0 to 19 use `random.Random(100+2*j)` for arrivals and `random.Random(101+2*j)` for service. Both models share arrivals within each pair. Equivalently, start at zero and update `sojourn = max(0, sojourn-gap) + duration`.

| Service | Theory (ms) | Mean of run means | SD across runs | Range of run means |
|---|---:|---:|---:|---:|
| Exponential | 200 | 204.13 | 14.14 | 173.52–229.94 |
| Fixed | 105 | 105.47 | 5.64 | 91.28–114.10 |

The spread describes run means. Individual requests have a different distribution.
