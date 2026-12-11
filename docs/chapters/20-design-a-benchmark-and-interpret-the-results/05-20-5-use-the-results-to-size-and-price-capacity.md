
<a id="sec-20-5"></a>

### 20.5. Use the results to size and price capacity

Compare the same workload and acceptance criteria. Let $X_A,X_B$ denote sustainable goodput and $L_A,L_B$ the same latency percentile at equal load. Relative throughput gain is $(X_B-X_A)/X_A$. Relative latency reduction is $(L_A-L_B)/L_A$. Going from 200 to 150 ms cuts latency by 25%, a time ratio of 1.33. Throughput still needs its own measurement.

With $n$ identical machines, throughput speedup is $S_n=X_n/X_1$ and efficiency is $E_n=S_n/n$. If one machine delivers 400/s and three deliver 900/s, then $S_3=2.25$ and $E_3=75\%$. Check whether the bottleneck shifted to the database, locks, or network. For a fixed amount of work with serial time fraction $f$ and a perfectly parallel remainder, Amdahl's ceiling on elapsed-time speedup is $1/[f+(1-f)/n]$. This model cannot directly predict service throughput when queues change with load.

Cost per million useful operations is $10^6 C/G_T$, where $C$ is total cost and $G_T$ is the **count** of useful operations in the same period. At USD 3/hour and an actual average of 100 useful operations/s, the cost is about USD 8.33 per million. Include database, storage, network, telemetry, and idle time. Report remaining capacity after losing a machine. The cheapest configuration at saturation may miss recovery targets.
