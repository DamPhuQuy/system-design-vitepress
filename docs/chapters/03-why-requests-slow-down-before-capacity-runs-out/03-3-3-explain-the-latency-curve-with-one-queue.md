
<a id="sec-3-3"></a>

### 3.3. Explain the latency curve with one queue

Queue notation A/S/c describes arrivals, service times, and parallel slots. M means memoryless, D means deterministic, and G allows a general distribution.

In M/M/1, independent Poisson arrivals occur at rate $\lambda$. One server processes jobs in arrival order, never idles with work waiting, and takes independent exponential times of mean $1/\mu$. Waiting space is unlimited and nobody leaves early. Assume $0<\rho=\lambda/\mu<1$.

At equilibrium, flows between adjacent queue sizes balance, so $p_n\lambda=p_{n+1}\mu$. Normalizing gives $p_n=(1-\rho)\rho^n$. Take the mean of that geometric distribution and apply Little’s law.

$$
L=\frac{\rho}{1-\rho},\qquad W=\frac1{\mu-\lambda},\qquad
W_q=W-\frac1\mu=\frac{\rho}{\mu-\lambda}.
$$

For total time $T$, $P(T>t)=e^{-(\mu-\lambda)t}$. The quantile at $0<p<1$ is $-\ln(1-p)/(\mu-\lambda)$. Section 3.6 derives it. Queue wait alone has a positive probability of zero.

| Arrivals/s at $\mu=100$/s | Utilization | Mean service | Mean total | Model p99 |
|---:|---:|---:|---:|---:|
| 50 | 50% | 10 ms | 20 ms | 92 ms |
| 80 | 80% | 10 ms | 50 ms | 230 ms |
| 95 | 95% | 10 ms | 200 ms | 921 ms |
| 99 | 99% | 10 ms | 1 s | 4.61 s |

Going from 80 to 95 arrivals/s raises traffic by 18.75% and quadruples mean latency. A p99 below 200 ms requires $\mu-\lambda>\ln(100)/0.2$ per second, or fewer than about 76.97 arrivals/s here. Different workloads need different headroom.

**How much does variability matter?** Let $c_a=\sigma_A/E[A]$ describe time between arrivals and $c_s=\sigma_S/E[S]$ describe service time. For a stable FCFS GI/G/1 queue with independent, identically distributed gaps and service times, independent streams, finite variances, and no abandonment, Kingman’s heavy-traffic approximation gives

$$
E[W_q]\approx\frac{\rho}{1-\rho}\frac{c_a^2+c_s^2}{2}E[S].
$$

Here and below $W_q$ inside a probability or expectation denotes the random wait. At 80% utilization and 10 ms mean service, both coefficients equal to one give 40 ms mean wait. Raising only $c_s$ to three gives 200 ms. Moving large files out of an interactive queue can help even at unchanged total CPU. Replay real traces for correlated bursts, priorities, or timeouts. See [Harchol-Balter’s textbook](https://www.cs.cmu.edu/~harchol/PerformanceModeling/book.html).
