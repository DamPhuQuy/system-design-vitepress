
<a id="sec-3-7"></a>

### 3.7. How long can a request wait for a worker?

Two workers each take 10 ms on average. A lone request still takes 10 ms on average when both are idle. Modeling them as one 5 ms server assumes both can work on the same request.

For M/M/c, use one shared FCFS queue, $c$ equal servers at rate $\mu$ each, Poisson arrivals, independent exponential service, unlimited space, and no abandonment. Set $a=\lambda/\mu$ and $\rho=a/c<1$.

With $n$ jobs, departures occur at rate $\min(n,c)\mu$. Balance adjacent states as in 3.3. Below $c$, weights are $a^n/n!$. From $c$ onward, successive weights have ratio $\rho$. Sum that geometric tail and normalize to get the probability of waiting, known as Erlang C.

$$
H=\frac{a^c}{c!(1-\rho)},\qquad
P_{\mathrm{wait}}=\frac{H}{\sum_{n=0}^{c-1}a^n/n!+H}.
$$

For $t\ge0$,

$$
P(W_q>t)=P_{\mathrm{wait}}e^{-(c\mu-\lambda)t},\qquad
E[W_q]=\frac{P_{\mathrm{wait}}}{c\mu-\lambda},\qquad
E[T]=E[W_q]+1/\mu.
$$

At 160 arrivals/s and 100 completions/s per worker, suppose fewer than 2% may **wait** over 20 ms.

| Workers | Utilization | Chance of waiting | Mean wait | Chance of waiting over 20 ms |
|---:|---:|---:|---:|---:|
| 2 | 80% | 71.11% | 17.78 ms | 31.95% |
| 3 | 53.33% | 27.38% | 1.96 ms | 1.665% |
| 4 | 40% | 9.07% | 0.38 ms | 0.075% |

Three workers meet the waiting target in this model. Change the deadline to **completion** within 20 ms and service alone misses it $e^{-2}\approx13.53\%$ of the time. No pool size fixes that. Change the work, service mechanism, or target.

Splitting arrivals independently 50/50 across two private queues gives two M/M/1 systems at 80/s each. Mean wait is 40 ms versus 17.78 ms with a shared queue. Pooling avoids idle workers while jobs wait elsewhere. It can also reduce locality or tenant isolation and introduce shared locks. More database connections can even lower $\mu$ through contention. Measure the new curve. See [Sztrik on multi-server queues](https://irh.inf.unideb.hu/~jsztrik/education/16/Queueing_Problems_Solutions_2021_Sztrik.pdf).

**Check.** Cap the queue at 20 and allow a 100 ms timeout. Erlang C no longer describes rejection because admission and departures changed. Simulate rejection, abandonment, timely success, and work that runs after timeout. Compare with the unlimited model.
