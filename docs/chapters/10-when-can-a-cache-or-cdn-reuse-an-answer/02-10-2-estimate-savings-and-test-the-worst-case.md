
<a id="sec-10-2"></a>

### 10.2. Estimate savings and test the worst case

For one request class and time window, count hits $H$ and misses $M$. Report bypasses and cache errors separately. The hit ratio $h=H/(H+M)$ is undefined when $H+M=0$. Suppose lookups yield $r$ hits or misses per second, each miss triggers one database query, and all other paths add $b$ queries/s, including fallback after cache errors. Then

$$
q_{DB}=b+r(1-h).
$$

Account for background refreshes, retries and extra queries per miss where applicable. For two layers, measure the second hit ratio **among first-layer misses**. If each of those lookups hits or misses at layer two, the fraction missing both is $(1-h_1)(1-h_2)$. This uses conditional probability and requires no independence assumption.

Let $c$ be lookup time, $d$ the database read time and $f$ any refill time the caller must wait for. Assume sequential work, unchanged database performance, hits costing only $c$, and $d+f>0$. Weight the paths by $h$ and $1-h$ to get $E[T]=h c+(1-h)(c+d+f)$. Simplifying and solving $E[T]<d$ gives the mean and the hit ratio required to beat a direct read.

$$
E[T]=c+(1-h)(d+f),\qquad h>\frac{c+f}{d+f}.
$$

If $c\ge d$, no feasible hit ratio improves the mean in this model. For $c=2$, $d=18$, $f=2$ ms, break-even is 20%. At $h=90\%$, the mean is 4 ms. With these exact constant times, p99 is still 22 ms because 10% take the slow path. If the most expensive keys are also the least popular, a single $d$ may overstate savings. Measure costs by key class.

A shop serves 900 category labels at 1 ms each and builds 100 price lists at 90 ms each. Ignore cache overhead and assume each class can reuse one valid, preloaded result. Caching labels gives a 90% hit ratio and saves 900 ms of total service time. Caching prices gives a 10% hit ratio and saves 9,000 ms. These are sums across requests. Wall time and CPU savings can differ. If CPU is scarce, repeat the calculation with measured CPU-seconds. Customer-specific pricing may rule out sharing and change the decision.

At TủĐề, suppose 8,000 lookups arrive each second. After reserving capacity for writes, the database can handle another 1,200 queries/s. A hit ratio of $1-1200/8000=85\%$ leaves no spare capacity. A drop from 95% to 85% triples miss traffic from 400 to 1,200/s. Losing the whole cache multiplies normal database demand by 20. Test a cold start. Limit concurrent reads on misses, prioritize enrollment transactions and allow the trending list to disappear temporarily. Unrestricted fallback on Redis timeouts can take down the database.

For files, also compute the fraction of bytes served from cache.

$$
h_B=\frac{\sum B_{hit}}{\sum B_{served}}.
$$

If 99 images of 10 kB each hit and one 100 MB video misses, 99% of requests hit but only about 0.98% of bytes come from cache. Compare bytes on the same side with the same compression. For origin billing, measure actual origin traffic. Prefetching, revalidation, range reads and multiple edges can change the total.
