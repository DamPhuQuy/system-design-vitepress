### Model-dependent formulas

| Measure | Formula | Variables, units, assumptions, and limits | Read |
|---|---|---|---|
| Next backlog | $Q'\approx\max(0,Q+(a-c)\Delta t)$ | $Q$ jobs at interval start; admitted arrivals $a$ and useful completions $c$ jobs/s; interval $\Delta t$ seconds. Assumes roughly steady rates, no abandonment, and enough buffer space. | [2.6](#sec-2-6) |
| Mean M/G/1 queue wait | $E[W_q]=\lambda E[S^2]/(2(1-\rho))$ | FCFS, independent Poisson input and independent i.i.d. service, stable $\rho=\lambda E[S]<1$, finite second moment. $\lambda$ jobs/s, $S$ seconds/job; result seconds. | [3.6](#sec-3-6) |
| M/M/c wait beyond $t$ | $P(W_q>t)=P_{wait}\exp[-(c\mu-\lambda)t]$ for $t\ge0$ | One shared queue, $c$ slots each with exponential service rate $\mu$ /s, Poisson arrivals $\lambda<c\mu$. $P_{wait}$ is Erlang C probability of waiting. For $t=0$, this gives $P_{wait}$; do not use for total residence time. | [3.7](#sec-3-7) |
| Log catch-up time | $B/(a-g)$ | Backlog $B$ bytes; apply/replay rate $a$ and new generation rate $g$ bytes/s, measured at the same layer. Requires $a>g$ and roughly constant rates. At or below parity, no finite catch-up. For fixed partitions, the slowest partition controls completion. | [8.2](#sec-8-2) |
| Write amplification | $B_{written}/B_{changed}$ | Bytes written divided by bytes logically changed; name the layer, interval, and compaction treatment. | [7](#sd-7) |
| Mean block read time | $\Delta t_{read,sum}/\Delta N_{reads}$ | Same device and interval. Overlapping I/O can sum to more time than elapsed wall time. | [17.2](#sec-17-2) |
| One-way link utilization | $8\Delta B/(C\Delta t)$ | $\Delta B$ bytes transferred, capacity $C$ bits/s and elapsed $\Delta t$ seconds in one direction. Avoid counting interfaces twice. | [17.2](#sec-17-2) |
| Classic histogram series | $K(b+3)$ | $K$ observed label sets, $b$ finite bounds plus +Inf, sum, and count. Excludes optional series. | [17.3](#sec-17-3) |
| Raw log bytes/day | $86400rkb$ | $r$ requests/s, mean $k$ lines/request, mean $b$ bytes/line; result bytes/day. Add background logs and account for compression, metadata, and retention separately. | [17.3](#sec-17-3) |
| Survival over time $t$ | $R(t)=e^{-\lambda_f t}$ | Constant failure hazard $\lambda_f$ per unit time and no repair in this survival probability. Availability also depends on repair. | [13.5](#sec-13-5) |
| Rolling budget change | $\Delta E_{left}=(1-s)(N_+-N_-)-(B_+-B_-)$ | Add entering eligible events/failures and remove expiring ones under the same SLO policy; keep denominators and classifications consistent. | [18.2](#sec-18-2) |
| Overall error rate during canary | $(1-f)e_b+fe_c$ | Actual traffic share $f$ on canary, baseline bad fraction $e_b$, canary bad fraction $e_c$; inspect each cohort too. | [14.4](#sec-14-4) |
| Event budget fraction consumed | $B_w/((1-s)N_T)$ | $B_w$ bad events in window; denominator is full-period budget based on eligible total $N_T$. A forecast denominator gives a forecast fraction. | [18.3](#sec-18-3) |
| Exact upper failure bound after zero failures | $1-\alpha^{1/n}$ | One-sided confidence $1-\alpha$, $n\ge1$ independent trials with a common failure probability. | [20.4](#sec-20-4) |
| Interval for a paired mean difference | $\bar d\pm t_{1-\alpha/2,m-1}s_d/\sqrt m$ | $m>1$ independent pairs; $\bar d$ and $s_d$ mean and sample SD of paired differences; check distribution and practical significance. | [20.4](#sec-20-4) |
| Carbon intensity per functional unit | $SCI=(O+M)/R$, with $O=\sum_j E_jI_j$ | $E_j$ electricity in kWh, $I_j$ regional carbon intensity in gCO$_2$e/kWh, $M$ allocated embodied emissions in gCO$_2$e, and $R$ functional units. Declare boundary and allocation; include significant supporting infrastructure and use a consistent functional unit. If $M$ is unknown, report operational emissions separately, not a complete SCI score. | [22.6](#sec-22-6) |

