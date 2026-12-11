### Investigating failures

| Question | Working estimate | Variables, units, and limits |
|---|---|---|
| How much traffic can one hot lock serve? | $1/E[H]$ completions/s | $H$ is exclusive hold time in seconds, with one completion per hold. Handoff gaps, additional work, or multiple locks change capacity. See [8.7](#sec-8-7). |
| How many permits would calls demand without a cap? | $L=\lambda_a E[T]$ | $\lambda_a$ attempts/s and $E[T]$ permit-seconds/attempt; $L$ is mean concurrent permits. This is demand under stable flow, not the count that a capped system actually admits. See [13.8](#sec-13-8) and [23.11](#sec-23-11). |
| How long can an old credential work? | $D\le\min(R+S,L+C+E)$ | $R$ remaining token life, $S$ expiry allowance, $L$ maximum age of sampled state, $C$ additional reuse time, and $E$ timing uncertainty, all in seconds. Both checks must be enforced on every serving path. A bypass invalidates the bound. See [14.6](#sec-14-6). |
| What read load reached a device? | $\Delta N/T$ operations/s; $\Delta B/T$ bytes/s | Same device, direction, and interval; use completed device requests and bytes. Database buffer visits answer a different question. See [23.7](#sec-23-7). |
| How long until a memory limit? | $\max(0,(M_{limit}-M_{now})/g)$ | Memory quantities must use the same accounting domain and units; $g>0$ is sustained growth in units/second. If already at/over limit, report zero or “already exceeded.” If $g\le0$, this linear model gives no future exhaustion time. Bursts, reclaim, and other processes can change it. See [23.8](#sec-23-8). |

