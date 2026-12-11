
<a id="sec-20-4"></a>

### 20.4. Percentiles and uncertainty

Sort $n$ durations in ascending order. The nearest-rank convention gives $Q_p=x_{(\lceil np\rceil)}$ for $0<p\le1$. Tools that interpolate can disagree. With 99 requests at 50 ms and one at 5,000 ms, the mean is 99.5 ms and nearest-rank p99 is still 50 ms. If that slow 1% matters, include deadline misses, timeouts, and a histogram.

A two-second timeout establishes a miss against a two-second deadline. If the deadline is five seconds, the same test cannot tell whether waiting longer would have worked. The server's actual completion time remains unknown. Omitting timeouts altogether introduces survivorship bias.

For a continuous population, expect $n(1-p)$ observations above its $p$ quantile. Roughly 100 observations beyond p99.9 require about 100,000 samples. This says little about precision in milliseconds. With independent draws, the probability of missing a tail of mass $q$ entirely is $(1-q)^n$. Even with $n=1000$ and $q=0.001$, the chance is about 36.8%.

#### Rare failures

After zero failures in $n$ independent Bernoulli trials with constant failure probability, the one-sided 95% upper bound satisfies $(1-p_U)^n=0.05$. Solving gives the bound and the clean sample size needed to keep it at or below target $p_0$.

$$
p_U=1-0.05^{1/n}\approx 3/n,\qquad
n\ge\left\lceil\frac{\ln(0.05)}{\ln(1-p_0)}\right\rceil.
$$

After 1,000 clean trials the upper bound is about 0.299%. Reaching 0.1% requires at least 2,995 clean trials under these assumptions. A few minutes in one region may miss daily or regional incidents entirely.

For $k$ failures, set $\hat p=k/n$ and use $z=1.96$ for an approximate two-sided 95% Wilson interval. Its endpoints are

$$
\frac{\hat p+z^2/(2n)\ \pm\ z\sqrt{\hat p(1-\hat p)/n+z^2/(4n^2)}}{1+z^2/n}.
$$

With 3 failures in 1,000 trials, the interval runs from about 0.102% to 0.878% around a point estimate of 0.3%. See [NIST on proportion intervals and exact binomial methods](https://www.itl.nist.gov/div898/handbook/prc/section2/prc241.htm). The familiar symmetric interval $\hat p\pm z\sqrt{\hat p(1-\hat p)/n}$ collapses to zero after zero failures, one reason to avoid it for rare events. [Brown, Cai, and DasGupta (2001)](https://doi.org/10.1214/ss/1009213286) examine coverage. For clustered failures, change the analysis unit to independent runs or time blocks long enough to preserve dependence.

#### Comparing versions

For $m$ independent pairs of runs, compute $d_i=Q_{0.95,B,i}-Q_{0.95,A,i}$ in ms. If the differences are approximately normal or the sampling distribution of their mean admits a good large-sample approximation, use the paired t interval

$$
\bar d=\frac{1}{m}\sum_i d_i,\qquad
s_d^2=\frac{\sum_i(d_i-\bar d)^2}{m-1},\qquad
\bar d\pm t_{0.975,m-1}\frac{s_d}{\sqrt m}.
$$

For differences $-24,-18,-22,-26,-20$, the mean is $\bar d=-22$, $s_d=\sqrt{10}$, and the t multiplier is about 2.776. The interval runs from −25.93 to −18.07 ms. Under this model the data support an improvement, but the interval still allows a mean reduction smaller than 20 ms. Five pairs give little leverage to check the distributional assumption. The target here is the **mean difference in per-run p95**. Pooling all requests and taking a percentile answers a different question. Confidence describes how often the interval procedure covers the target over repeated samples. See [NIST on intervals for the mean](https://www.itl.nist.gov/div898/handbook/eda/section3/eda352.htm).

For skewed data, consider bootstrapping whole pairs or time blocks. Resample the same number of units with replacement, recompute the target, and repeat several thousand times with a recorded seed. The 2.5th and 97.5th percentiles of the results give an approximate interval. For a whole-run p99, merge samples or buckets anew in each replicate. Try several block lengths. Resampling cannot supply missing peaks, unseen incidents, or enough independent runs when you have very few. Set the run count and decision criteria in advance to avoid stopping at a favorable result.

#### An interval for p99 itself

To express uncertainty in milliseconds, assume $n$ independent, fully observed latencies from the same continuous distribution. Let $q_p$ be the population quantile and $K$ the number of observations below it. Each draw falls below $q_p$ with probability $p$, so $K$ is binomial with parameters $n,p$. Number the sorted observations from 1. The interval from rank $l$ to rank $u$ has coverage

$$
P\big(X_{(l)}\le q_p\le X_{(u)}\big)
= P(l\le K\le u-1)
= \sum_{j=l}^{u-1}\binom{n}{j}p^j(1-p)^{n-j}.
$$

The upper count is $u-1$ because if $u$ observations fall below the true quantile, the observation at rank $u$ also lies below it. Choose the ranks before inspecting sample values. For $n=1000$ and $p=0.99$, ranks 983 and 997 yield about 97.61% coverage. Verify it in Python.

```python
from math import comb
n, p, lo, hi = 1000, 0.99, 983, 997
coverage = sum(comb(n, j) * p**j * (1-p)**(n-j)
               for j in range(lo, hi))
print(round(coverage, 6))  # 0.976095
```

If the two values are 180 and 900 ms, a point estimate below 200 ms hardly settles the decision. Values of 180 and 185 ms give the same coverage with much less uncertainty in milliseconds. With small samples, even the maximum may fail to provide a finite upper bound at the desired confidence. The maximum of 100 independent draws falls below population p99 with probability $0.99^{100}\approx36.6\%$.

Rounding creates ties, timeouts obscure the tail, and clustered traffic violates independence. The exact coverage above need not hold in those settings. With histogram data, also account for the widths of the buckets containing the two ranks. If the question is how many operations finish under 200 ms, count them directly and estimate an interval for that fraction. See the [University of Virginia guide to rank-based percentile intervals](https://library.virginia.edu/data/articles/distribution-free-confidence-intervals-percentiles).

#### Plan the number of repetitions

Choose a primary outcome. Let $\alpha$ be the probability of rejecting a true null hypothesis, $\beta$ the probability of missing a specified effect, and $1-\beta$ the statistical power at that effect. In the paired design, let $\sigma_d$ denote the standard deviation of independent paired differences. The standard error of their mean is $\sigma_d/\sqrt m$. For a two-sided test, a normal approximation gives the number of pairs needed to detect an effect at distance $\Delta$ from the null value.

$$
m\approx\left\lceil
\left(\frac{(z_{1-\alpha/2}+z_{1-\beta})\sigma_d}{\Delta}\right)^2
\right\rceil.
$$

Here $z_a$ is the standard normal quantile at level $a$. Suppose a pilot gives $\sigma_d\approx20$ ms. To detect a 10 ms difference from zero at $\alpha=5\%$ and 80% power, use $z_{0.975}\approx1.96$ and $z_{0.8}\approx0.84$. Budget about 32 **pairs**, or 64 runs. Halving the detectable difference roughly quadruples the repetitions. Refine the estimate with a noncentral t calculation or simulation as appropriate for small samples, uncertain variance, or skew. See [NIST on sample size](https://www.itl.nist.gov/div898/handbook/prc/section2/prc222.htm).

If deployment requires a reduction greater than 20 ms and you expect 30 ms, the distance to the decision boundary is 10 ms. For a prespecified one-sided test, replace $z_{1-\alpha/2}$ with $z_{1-\alpha}$. Watch the sign. For $d=B-A$, the upper bound on the read difference must fall below −20 ms. To rule out more than 10 ms of write regression, the corresponding upper bound must be at most +10 ms. Failure to detect a difference from zero leaves equivalence unresolved.

Suppose you search for any improvement across 20 independent tests, all with true nulls and a 5% false positive rate. The chance of at least one false positive is $1-0.95^{20}\approx64.2\%$. Prespecify the main outcome, label exploratory findings, and confirm them on fresh runs. To bound the chance of any false positive across a family of $h$ tests, Bonferroni assigns each test a level of $\alpha/h$. The bound holds even under dependence, at a possible cost in power. Reserve formal tests for decisions that need them.
