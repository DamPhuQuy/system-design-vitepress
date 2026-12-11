
<a id="sec-3-4"></a>

### 3.4. Find the critical path

Authentication takes 10 ms. Calls A and B start together and take 40 and 90 ms. Joining takes 5 ms. With no gaps the request takes $10+\max(40,90)+5=105$ ms. Trace the slowest dependent path per request. Adding child durations to an inclusive parent counts time twice. Means add for sequential work. Percentiles generally do not.

If all $n$ independent branches must finish by $t$ and each succeeds with probability $F(t)$, the group succeeds with probability $F(t)^n$. At 99% per branch, only 36.6% of requests with 100 branches finish on time. To reach 99% overall, each needs about 99.98995% under these assumptions.

Shared dependencies change the result. Measure joint behavior. Even without independence, the union bound gives

$$
P\left(\bigcup_i\{T_i>t_i\}\right)\le\sum_i P(T_i>t_i).
$$

Allocate both time and acceptable miss probability across the critical path. Check the whole journey. See [Dean and Barroso, The Tail at Scale](https://research.google/pubs/the-tail-at-scale/).
