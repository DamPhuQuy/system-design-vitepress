
<a id="sec-18-2"></a>

### 18.2. What the denominator means

Let $N>0$ count eligible events, $G$ good events, $B=N-G$ bad events and $s\in(0,1)$ the target. Then

$$
SLI=G/N,\quad e=B/N,\quad E=(1-s)N,\quad
E_{\mathrm{left}}=E-B,\quad f_{\mathrm{used}}=B/E.
$$

Here $e$ is the failure fraction, $E$ the budget, $E_{\mathrm{left}}$ the balance and $f_{\mathrm{used}}$ the fraction spent. For a closed period, at most $\lfloor E\rfloor$ whole failures fit. Keep negative balances to show the overrun. For an open period the final $N$ is unknown. Separate the observed budget from a forecast. Record the time zone and treatment of late events.

Suppose a closed period has two million operations, a 99.9% target and 1,300 bad outcomes. The SLI is 99.935%. The budget was 2,000 failures and 65% was spent, leaving room for 700 more in that period. A **time-based** objective over 30 days would allow $30\times24\times60\times0.001=43.2$ bad minutes. A single minute at enrollment opening might account for most of the day's operations. You need the traffic distribution to relate minutes to requests.

- For an event objective, use $\sum G_i/\sum N_i$. Two regions with 99/100 and 1/10 good events give 100/110, about 90.91%. The mean of the regional percentages is 54.5%. That gives each region equal weight. Inspect both regions as well.
- For a window objective, you might require 99% of minutes to have p95 at most 200 ms. Specify empty minutes and minimum sample counts. A busy eligible minute weighs as much as a quiet one.
- For joint conditions, count the intersection. Among 10,000 operations, 80 are incorrect, 120 slow and 30 both. Bad outcomes total $80+120-30=170$, giving an SLI of 98.3%. Separate marginal charts cannot recover the overlap. Record mutually exclusive final outcomes or use a histogram of correct outcomes with all eligible operations in the denominator.

A rolling window can regain budget as old errors leave. Suppose each day carries equal traffic. One day has 3% failures and the other 29 are perfect. The 30-day window exactly meets 99.9%. If tomorrow is perfect and replaces a perfect day, the balance stays at zero. If the bad day leaves, the entire budget returns.

Between successive windows let $N_+,B_+$ be entering events and failures and $N_-,B_-$ those leaving. The balance changes by

$$
\Delta E_{\mathrm{left}}=(1-s)(N_+-N_-)-(B_+-B_-).
$$

Track when large incidents leave the window. For an open calendar period, forecast total $N_T$ under low, typical and high demand and report the range of balances. Avoid rounding before computing integer limits. For a $999/1000$ target, compare $1000G\ge999N$ to avoid floating-point error at the boundary.
