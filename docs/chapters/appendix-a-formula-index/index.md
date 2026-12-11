
<a id="sd-25"></a>

## Appendix A. Formula index

[One example per chapter](#math-map) · [Delivery, recovery and optimization](#operating-math)

[Contents](#contents) · [Chapter 2](#sd-2) · [Chapter 3](#sd-3) · [Chapter 22](#sd-22)

Choose a calculation here, then follow its link for assumptions and measurement advice. Each row defines its own symbols. Unless a row says otherwise, use positive denominators and matched populations, time windows, and measurement boundaries.

#### Read the notation

| Symbol or conversion | Meaning | Common mistake |
|---|---|---|
| $N$, $T$, $\lambda=N/T$ | Count, elapsed time and average rate over that interval | Treating a daily average as a peak or counting attempts as distinct actions |
| $E[X]$, $q_p(X)$ | Population mean and quantile at cumulative probability $p$. For empirical nearest rank, sort $n$ samples and take one-based rank $\lceil pn\rceil$ for $0<p\le1$ | Adding component p99s or averaging host p99s to obtain an end-to-end percentile |
| $\Pr(A\mid B)$ | Probability of A among cases where B holds, with positive probability of B | Multiplying marginal availability figures when hosts share a dependency |
| $\Delta$, $\sum$, $\max$, $\min$ | Change under the stated sign convention, sum, largest and smallest | Summing durations of parallel spans that overlap |
| $\lceil x\rceil$, $\lfloor x\rfloor$ | Round toward positive or negative infinity respectively | Rounding required hosts down or allowed whole failures up. Use exact decimals or fractions near integer boundaries |
| $=$, $\approx$, $\le$ | Equality, approximation and upper bound | Treating a planning estimate as a guarantee |
| $1\text{ ms}=10^{-3}\text{ s}$, 8 bits per byte | 100 Mbit/s can carry at most 12.5 MB/s before overhead, using decimal prefixes | Mixing milliseconds with seconds or MB ($10^6$ bytes) with MiB ($2^{20}$ bytes) |
| Percentage change and percentage points | Going from 2% to 3% failures adds one percentage point and increases the rate by 50% relative to baseline | Reporting relative change from a zero baseline. Report the absolute change instead |

**Derive before substituting.** Over ten seconds, 2,000 requests each occupy a worker for 25 ms on average. They consume 50 worker-seconds. Spread over ten seconds this is five busy workers on average, assuming the whole occupancy falls inside the interval. Equivalently, $200/\text{s}\times0.025\text{ s}=5$. For a finite observation window, include work already in flight and clip each occupancy to the window. If all requests arrive together, five workers may miss nearly every deadline. Keep the arrival history when sizing for a tail target.

