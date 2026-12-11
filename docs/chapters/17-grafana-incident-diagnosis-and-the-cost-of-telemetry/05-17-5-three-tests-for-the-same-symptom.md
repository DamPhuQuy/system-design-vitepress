
<a id="sec-17-5"></a>

### 17.5. Three tests for the same symptom

API p99 triples after a deployment. Before opening the dashboard, write down what would change your mind.

| Hypothesis | Prediction | Low-risk lab test |
|---|---|---|
| The release consumes more CPU on the same input | More CPU seconds per operation and a hot call path | Replay identical inputs against both versions under a fixed quota and compare profiles |
| More traffic now takes inherently slower paths | Distributions within route and size groups stay similar | Recombine the distributions using the same group weights, then compute p99 |
| The measurement changed | Client latency and raw durations stay stable while buckets or span boundaries change | Feed identical known durations through both measurement configurations |

Light requests always take 20 ms and heavy ones take 900 ms. At a 0.5% heavy share, overall empirical p99 is 20 ms. At 2%, p99 becomes 900 ms even though both groups are unchanged.

To standardize the mix, choose reference weights $w_k\ge0$ with $\sum_k w_k=1$. Let $F_k(t)$ be the fraction in group $k$ completing within $t$. Compute $F^*(t)=\sum_k w_k F_k(t)$ and find the first threshold reaching 0.99. Compare only groups defined consistently and observed in both versions. Also report the actual user experience under the real mix. A change in traffic can still require a service change.

Apply the same test to inference by input length, downloads by file size or order processing by item count. If two explanations survive, identify the cheapest measurement that would distinguish them.
