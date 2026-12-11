### Main course formulas

| Measure | Formula | Variables, units, assumptions, and limits | Read |
|---|---|---|---|
| Rate across a boundary | $X=N/T$ | $N$ operations and $T$ seconds; $X$ operations/s. Name the stage: offered, admitted, completed, or useful. | [2](#sd-2), [20](#sd-20) |
| Demand at a tier | $\sum_i\lambda_i d_i$ | Traffic class $i$: $\lambda_i$ requests/s, $d_i$ resource-seconds/request; result is resource-seconds per second. | [2](#sd-2) |
| Retained logical bytes | $wbt$ | Append-only estimate: $w$ records/s, $b$ bytes/record, $t$ seconds; result bytes. Add compression, indexes, copies, backups, and overhead separately. | [2](#sd-2) |
| Time to reach a reserve | $\max(0,(F-B)/g)$ | $F$ free bytes, $B$ reserved bytes, positive net growth $g$ bytes/s; result seconds. If $g\le0$, the linear model predicts no future reserve crossing. | [2](#sd-2) |
| Payload bandwidth | $8\lambda b$ bit/s | $\lambda$ messages/s and mean $b$ bytes/message. Add overhead and separate directions. | [2](#sd-2) |
| Bandwidth-delay product | $BW\times RTT$ | $BW$ bits/s and round-trip time $RTT$ seconds give bits in flight; divide by 8 for bytes. | [4](#sd-4) |
| Mean work in system | $L=\lambda W$ | Stable matched population; $\lambda$ completed work/s and $W$ mean residence seconds give mean concurrent work $L$. Include waiting. | [3](#sd-3) |
| Closed-user throughput | $X=N/(R+Z)$ | $N$ users, mean response time $R$ seconds, mean think time $Z$ seconds; one action per response/think cycle and no other think work. | [3](#sd-3), [20](#sd-20) |
| Throughput ceiling | $X_{max}\le\min_{i:D_i>0}m_i/D_i$ | Fixed demand: $m_i$ equivalent resource units and $D_i$ resource-seconds/operation give operations/s. Skew, synchronization, background work, and latency targets lower the bound. | [3](#sd-3) |
| Minimum total hosts to survive losing $f$ | $f+\lceil\lambda/c\rceil$ | $\lambda$ peak requests/s and $c$ tested requests/s per surviving host within target. Equal load, no shared limit, and sufficient routing assumed. | [3](#sd-3), [6](#sd-6) |
| Ideal speedup | $S(n)\le1/(s+(1-s)/n)$ | Fixed work on $n$ processors; $s$ is serial fraction. Assumes unchanged work and ideal parallel division; overhead makes real speedup lower. | [3](#sd-3) |
| Mean M/M/1 residence time | $W=1/(\mu-\lambda)$ | One stable queue, Poisson arrivals $\lambda$ and exponential service rate $\mu$, both /s; $\lambda<\mu$. Result seconds. | [3](#sd-3) |
| Mean wait with variability | $E[W_q]\approx\frac{\rho(c_a^2+c_s^2)E[S]}{2(1-\rho)}$ | Kingman heavy-traffic approximation for stable single-server FCFS; $\rho$ utilization, $c_a,c_s$ coefficients of variation, $E[S]$ mean service seconds. Not an exact tail model. | [3](#sd-3) |
| All independent branches finish by $t$ | $\prod_i F_i(t)$ | $F_i(t)=P(T_i\le t)$ for branch $i$; valid when branches are independent and every branch is required. | [3](#sd-3) |
| Origin requests from cache misses | $\lambda(1-h)$ | $\lambda$ lookups/s and hit fraction $0\le h\le1$; one origin request per miss. Add bypass, retries, and refresh separately. | [10](#sd-10) |
| Mean cache-path latency | $hT_h+(1-h)T_m$ | Hit/miss fractions $h,1-h$; $T_h$ hit time and $T_m$ full miss-path time in the same units. Miss time includes failed lookup. | [10](#sd-10) |
| Backlog drain time | $B/(\mu-\lambda)$ | Positive backlog $B$ in a named work unit; fresh arrivals $\lambda$ and useful departures $\mu$ in that unit/second. Requires $\mu>\lambda$ and roughly steady rates; at or below parity, no net drain. Check each fixed partition separately. | [11](#sd-11) |
| Slots for mean demand | $\lceil\lambda E[S]/u\rceil$ | $\lambda$ jobs/s, mean slot occupancy $E[S]$ seconds/job, target utilization $0<u<1$. One job per slot. A mean-load starting estimate only; size queueing tails and deadlines separately. | [11](#sd-11) |
| Mean attempts per action | $E[A]=\sum_{i=0}^{k-1}p^i$ | At most $k\ge1$ attempts; each attempt is retried with the same conditional probability $0\le p\le1$. Finite sum also works at $p=1$, giving $E[A]=k$. For $p\ne1$, it equals $(1-p^k)/(1-p)$. | [13](#sd-13) |
| Token-bucket attempt upper bound | $\lfloor B+rt\rfloor$ | Bucket begins with $B$ whole tokens and refills continuously at $r$ tokens/s over $t$ seconds; one token/request. Refills lost while the bucket is full can reduce actual admissions. Bucket capacity limits stored tokens, not cumulative admissions. | [13](#sd-13) |
| All required dependencies available | $\prod_i A_i$ | $A_i$ availability fractions; dependencies independent and all required. Shared failures invalidate independence. | [13](#sd-13) |
| At least one copy available | $1-\prod_i(1-A_i)$ | Independent copies with adequate capacity and perfect routing. Availability alone does not prove useful service. | [13](#sd-13) |
| Votes for a strict majority | $\lfloor n/2\rfloor+1$ | $n$ fixed voters; threshold count only. Protocol correctness, durable votes, membership changes, and failure assumptions still matter. | [8](#sd-8) |
| Guaranteed read/write set overlap | $R+W>N$ | Read and write set sizes $R,W$ among the same $N$ replicas. Intersection alone does not prove linearizability. | [8](#sd-8) |
| Maximum label combinations | $\prod_j k_j$ | $k_j$ possible values for label $j$; upper bound, not a prediction. Only observed combinations create series; churn can grow daily totals. | [17](#sd-17) |
| Metric samples per day | $86400S/\Delta$ | $S$ stable active series and scrape interval $\Delta$ seconds; excludes churn, retries, and storage overhead. | [17](#sd-17) |
| Probability sampling captures an error | $1-(1-p)^n$ | $n$ distinct errors independently sampled with probability $p$ each. Correlated or biased sampling changes the result. | [15](#sd-15) |
| Pooled fraction | $\sum_iG_i/\sum_iN_i$ | Disjoint groups with consistent definitions; $G_i$ good of $N_i$ eligible. Weight by the intended population. | [16](#sd-16), [18](#sd-18) |
| Nearest-rank quantile | $x_{(\lceil pn\rceil)}$ | Sorted sample indexed from one, $n\ge1$, $0<p\le1$. Report convention, sample size, and timeout treatment. | [20](#sd-20) |
| Classic histogram quantile | $a+(b-a)(pN-C_a)/(C_b-C_a)$ | Interpolate linearly in the finite bucket $(a,b]$ with $C_a<pN\le C_b$; $C_a,C_b$ are cumulative counts at bounds and $N$ total count. Approximate, not raw-sample exact. | [16](#sd-16) |
| Nominal error budget | $E=(1-s)N$; whole events $B=\lfloor E\rfloor$ | $s$ success target and $N$ eligible events in a fixed window. A time-based SLO needs time units instead. | [18](#sd-18) |
| Remaining error budget | $E_{left}=E-B_{bad}$ | $E=(1-s)N$ nominal budget and $B_{bad}$ observed bad events; keep signed value to show overspend. Remaining whole-event headroom is $\lfloor E\rfloor-B_{bad}$. | [18](#sd-18) |
| Burn rate | $b=(B_w/N_w)/(1-s)$ | $B_w$ bad and $N_w>0$ eligible events in window $w$. Undefined with no eligible observations. | [18](#sd-18) |
| Budget share spent in a window | $bN_w/N_T$ | Burn $b$, window eligible count $N_w$, period eligible count $N_T>0$. Forecast $N_T$ makes the result a forecast. | [18](#sd-18) |
| Alert precision and recall | $TP/(TP+FP)$; $TP/(TP+FN)$ | True/false positives/negatives from a detector matched against an independent incident record; name an empty-denominator result. | [18](#sd-18) |
| Goodput | $N_{good}/T$ | Count each correct, timely operation once across retries; $T$ is the length in seconds of the cohort intake window. Wait for all deadlines before scoring, keeping $T$ fixed. | [20](#sd-20) |
| Dropped schedule fraction | $D/(D+S)$ | $D$ dropped and $S$ started from the same scheduled population. | [21](#sd-21) |
| Relative improvement when lower is better | $(x_{old}-x_{new})/x_{old}$ | Match measures and require $x_{old}>0$. Report as a fraction or percent; distinguish from percentage-point change. | [20](#sd-20) |
| Approximate upper failure bound after zero observed failures | $3/n$ | Rule-of-three approximation, one-sided 95%, $n$ sufficiently large independent trials with common risk. See exact expression below. | [20](#sd-20) |
| Cost per 1,000 good outcomes | $1000C/G$ | Cost $C$ and good outcomes $G>0$ from same period and quality target. State currency and scope; report zero outcomes separately. | [22](#sd-22) |

