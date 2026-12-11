### Choose an equation and test its limits

1. **Name the quantity and boundary.** Say whether a rate counts offered, admitted, started, completed, or useful work. Identify the resource, population, and time interval.
2. **Write units beside each input.** Convert before substituting. For example, requests/s × seconds/request gives requests in flight; bits/s × seconds gives bits. Keep attempts, logical operations, bytes, elapsed seconds, and resource-seconds separate.
3. **Choose the claim type.** A conservation identity should balance exactly. A capacity bound is conditional on its assumptions. A queueing model needs a workload that fits its assumptions. A forecast is an estimate to compare with later measurements.
4. **Check the edges.** Try zero demand, no errors, a full cache miss, no spare capacity, a denominator near zero, and load at or above service capacity. State “undefined,” “already exceeded,” or “no steady drain” where appropriate; do not report a misleading negative or infinite estimate as an ordinary result.
5. **Carry uncertainty through the decision.** Keep sample size, missing and unresolved outcomes, estimator, timeouts, and dependence visible. A confidence interval describes sampling uncertainty under its model; it does not fix selection bias, wrong denominators, or a changed workload. Compare predictions against held-out periods and a measurement with a different failure mode.

An estimate is useful when the assumptions are close enough for the decision and the likely error is understood. A bound is useful when its assumptions hold and even its most favorable limit rules a design out. If an assumption is uncertain, calculate a range and identify the measurement that would narrow it.
