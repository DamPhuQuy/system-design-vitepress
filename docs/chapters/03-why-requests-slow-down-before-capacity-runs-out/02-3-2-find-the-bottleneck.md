
<a id="sec-3-2"></a>

### 3.2. Find the bottleneck

An operation visits resource $i$ an average of $V_i$ times. Each visit uses $S_i$ seconds on average, weighted by visits. Demand is $D_i=V_iS_i$. With $m_i$ equivalent units, stable throughput $X$, and all work accounted for,

$$
U_i=XD_i/m_i,\qquad X_{\max}\le\min_{i:D_i>0}m_i/D_i.
$$

If background work already occupies fraction $u_{0i}$, add it to utilization and replace the bound’s numerator with $m_i(1-u_{0i})$. This ceiling assumes fixed demand. Skew, synchronization, and latency targets can lower it.

Four cores at 3 ms CPU per operation yield at most about 1,333 operations/s. A shared lock held for 2 ms on every operation caps the service at 500/s even with eight cores. If only 10% acquire it, mean lock demand falls to 0.2 ms. Recheck during booking spikes.

If each server sustains $c$ requests/s **within the service target**, surviving the loss of $f$ equal servers requires at least

$$
n\ge f+\lceil\lambda_{\mathrm{peak}}/c\rceil.
$$

At 1,000/s with a safe 400/s per server, you need three normally or four to lose one. If 400 is a hard ceiling and tests justify operating at 70%, you need five to lose one. Avoid reserving the same margin twice. Remove a server and check the database, cold caches, routing, and connection balance.

For a fixed job, speedup is $S(n)=T_1/T_n$ and efficiency is $S(n)/n$. If fraction $s$ of the original time stays serial, [Amdahl’s law](https://doi.org/10.1145/1465482.1465560) gives

$$
S(n)\le \frac{1}{s+(1-s)/n}.
$$

This assumes unchanged work and core speed, ideal division of parallel work, and no extra cache benefit. At $s=0.2$, eight cores give at most 3.33 times the speed. The limit is five. To study service scaling, also increase demand and measure throughput at the same quality target.
