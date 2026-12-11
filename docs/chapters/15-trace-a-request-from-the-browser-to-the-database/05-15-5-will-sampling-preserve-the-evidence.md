
<a id="sec-15-5"></a>

### 15.5. Will sampling preserve the evidence?

Head sampling decides early, often by trace ID and the parent's decision. It saves bandwidth before you know which requests will run slowly. Tail sampling waits a bounded time and can favor errors or slow traces based on arriving spans. Route each trace to one decision point, budget memory while waiting, handle late spans and measure drops under load. Tail sampling cannot recover data discarded upstream. See [OTel sampling](https://opentelemetry.io/docs/concepts/sampling/).

If you retain each of $n$ failing traces independently with probability $p$, the probability of seeing at least one is $1-(1-p)^n$. The complementary event is missing them all. At $p=0.01$ and $n=20$, the chance is only 18.2%. For at least a 95% chance of seeing one of 20 failures, you need $p\ge 1-0.05^{1/20}\approx13.9\%$. One example tells you little about the distribution. If failures cluster on an instance whose exporter has died, independence fails and even this estimate may be optimistic.

Keep every failure and 1% of successes. Out of 100 failures and 9,900 successes, expect to retain 100 and 99 respectively. Stored traces might suggest a failure rate near 50% when the true rate is 1%. Use counters covering all traffic for the service level indicator (SLI) and check their completeness.

[Horvitz and Thompson, 1952](https://doi.org/10.1080/01621459.1952.10483446) give an estimator for totals under unequal sampling. Let event $i$ have a fixed value $y_i$ in the population of interest and a known probability $p_i>0$ of appearing in the observed set $S$. Estimate the total as

$$
\widehat Y=\sum_{i\in S}\frac{y_i}{p_i}.
$$

The inclusion indicator has expectation $p_i$, so each event contributes $y_i$ on average. Set $y_i=1$ to estimate event count or use a failure indicator to estimate total failures. A ratio of estimated totals can still be biased. Large weights can make estimates unstable. You need the probability of reaching the analysis dataset, including filtering and export losses. Weighting cannot recover a group with $p_i=0$. An SDK sampling setting alone rarely accounts for losing a Collector.

**Exercise.** An upload trace shows a 40 ms server span. The video takes 15 minutes to become playable. Draw the missing timestamps before reading on.

Include durable acceptance, enqueue, dequeue, processing start, object write completion, metadata publication and the first successful client read. Separate queue wait, retries, processing and transfer. Count unfinished jobs too.
