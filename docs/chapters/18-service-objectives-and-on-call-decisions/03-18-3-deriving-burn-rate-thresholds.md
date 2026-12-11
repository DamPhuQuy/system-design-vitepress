
<a id="sec-18-3"></a>

### 18.3. Deriving burn rate thresholds

Define burn rate $b=e_w/(1-s)$ from the failure fraction over window $w$. At $b=1$, each event consumes budget at the allowed average pace. With traffic and no errors, $b=0$. With no observations, the fraction is undefined.

With uniform traffic, a constant failure fraction, a full budget and fixed period $T$, time to exhaustion is approximately $T/b$ for $b>0$. With fraction $r$ of the original budget left, use $rT/b$ under the same assumptions. For uneven traffic, use event counts.

$$
f_w=\frac{B_w}{(1-s)N_T}=b\frac{N_w}{N_T}
\quad\approx b\frac{w}{T},\qquad
b_{\mathrm{threshold}}\approx f_{\mathrm{target}}\frac{T}{w}.
$$

Here $B_w,N_w$ count bad and eligible events in a window entirely inside $T$. The full period contains $N_T$ eligible events. The first equality is exact for complete counts with consistent classification. If the period is open, label $N_T$ as a forecast or use a fully observed rolling period. If projected time to exhaustion $rT/b$ exceeds the time left, the budget should last through the period under those assumptions.

Choose a fraction $f_{\mathrm{target}}$ worth alerting on. To flag a one-hour burn that could spend 2% of a 30-day budget, use $0.02\times720/1=14.4$. For a 99.9% SLO this means 1.44% bad outcomes. If that hour actually carries 10% of the period's requests, a burn of 14.4 consumes **144%** of the budget. Track absolute errors during exam season.

The [SRE Workbook on alerting](https://sre.google/workbook/alerting-on-slos/) tests whether both a long and a short window exceed the same threshold. This looks for material harm that is still occurring. Combine pairs with OR. The example expressions include the optional 24-hour branch beyond the authors' shorter recommendation table. Replay historical incidents to tune the rules for your own 30-day period.

| Action | Long and short windows | Burn | Budget spent over long window at uniform traffic |
|---|---|---:|---:|
| Page | 1 h and 5 min | 14.4 | 2% |
| Page | 6 h and 30 min | 6 | 5% |
| Open a ticket | 24 h and 2 h | 3 | 10% |
| Open a trend ticket | 3 days and 6 h | 1 | 10% |

The short window clears sooner after recovery. A `for` clause requires the expression to remain true for an additional interval and may miss intermittent failures. Calculate consumption separately. On a route with a handful of hourly operations, a single failure might matter greatly even though the estimated rate is uncertain. Combine probes, individual checks for high-value operations and appropriate routing. A hard minimum count can hide a low-volume outage.

**How long until detection?** Suppose the long window $W$ starts full of clean data and traffic stays uniform. At time zero the failure fraction jumps to a constant $e_1$. After $t\le W$, only fraction $t/W$ of the window contains affected traffic. Its failure fraction is $e_1t/W$. For threshold $\theta=b_{\mathrm{threshold}}(1-s)$ with $e_1>\theta$, the ideal time to reach the threshold is

$$
t_{\mathrm{hit}}=W\frac{\theta}{e_1}.
$$

With a previous baseline $e_0<\theta$, replace the fraction by $(\theta-e_0)/(e_1-e_0)$. For this step change and equal thresholds, the long window determines when the pair can fire. With $W=60$ minutes, $\theta=0.0144$ and $e_1=0.15$, the long window reaches threshold in 5.76 minutes. The five-minute window takes 0.48 minutes.

Suppose both windows have settled at 15% failures and the service recovers completely. The short window falls to threshold in $5(1-0.0144/0.15)=4.52$ minutes. Allow for collection delay, evaluation cadence, notification grouping and delivery. Compare with the time available to intervene. For variable traffic replace $t/W$ with the share of new events.

Check two limits. First, $e_w\le1$, so the largest possible burn is $1/(1-s)$. With a 90% SLO, even total failure gives a burn of ten. A copied 14.4 threshold could never fire. Second, clients may be unable to reach the counter during a total outage. Use an independent probe and measure at the outer edge.

**Can the team act in time?** Let $E_r$ be the remaining forecast failure allowance for a fixed period, $\lambda$ eligible operations per second and $e$ the current failure fraction. Given a positive starting balance $E_r$ and constant $\lambda e>0$, time left is about $E_r/(\lambda e)$. With 600 failures left, 100 operations/s and 15% failures, you have 40 seconds. Waiting almost six minutes to page someone is too late. Consider stopping a faulty canary automatically or adding a peak-hour rule. Include the cost of false interventions.
