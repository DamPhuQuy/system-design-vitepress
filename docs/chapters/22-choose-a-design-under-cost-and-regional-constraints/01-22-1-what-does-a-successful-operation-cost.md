
<a id="sec-22-1"></a>

### 22.1. What does a successful operation cost?

Once two designs meet the same correctness and service targets, compare cost per useful outcome. [FinOps](https://www.finops.org/wg/introduction-cloud-unit-economics/) calls this unit economics. Match the time period, region, currency, redundancy, labor, and allocation of shared costs.

$$
C=C_{\mathrm{fixed}}+\sum_i q_i p_i+C_{\mathrm{ops}}+C_{\mathrm{migration}}/H,\qquad
c_{1000}=1000C/G.
$$

$q_i$ is billable usage at unit price $p_i$. Spread migration cost across $H$ periods. $G>0$ counts good outcomes in the period. Price each tier separately. Include spare hosts, disks, snapshots, object requests, cross-region traffic, internet egress, load balancers, IPs, telemetry, test environments, on-call work, and recovery drills. Report engineer hours separately if you lack a labor rate.

Suppose A costs 30 units monthly plus 0.8 per million operations. B costs 8 plus 3 per million. At $x$ million operations, $30+0.8x=8+3x$ gives $x=10$. B costs less below ten million. A costs less above it if capacity holds. An extra host at eight million changes the equation. If only 90% of one design’s operations succeed, check eligibility again and divide by each design’s actual good count.

For $\Delta G>0$, $\Delta C/\Delta G$ measures incremental cost per extra good outcome over comparable periods. Small changes approximate marginal cost. A standby may contribute little ordinary throughput while protecting recovery. Price that protection separately. Estimate expected loss as $\sum_j P_j L_j$ for disjoint scenarios or additive losses without double counting. Show ranges for uncertain probabilities. Enforce mandatory constraints before comparing expected costs.
