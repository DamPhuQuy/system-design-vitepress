
<a id="sec-21-5"></a>

### 21.5. Release exercise and report template

Version B has a lower overall p95 than A. Yet B is slower on both read and write routes individually. Mean CPU is only 40%, timeouts rise, and the generator drops 3% of iterations. Would you deploy? Design the next experiment.

*Hint.* Plot separate histograms. Change the fast route's share from 70% to 99%. Look for places where requests can wait while CPU sits idle.

*Solution.* Hold the release. Suppose every read takes 20 ms and every write 400 ms on A. With 30% writes, p95 is 400 ms. On B, reads take 30 ms and writes 500 ms, but writes fall to 1%, so p95 is 30 ms. The traffic mix alone reverses the aggregate conclusion, even before accounting for timeouts. Hold the mix fixed, report timeouts over all sent requests, and inspect schedule lag, generator capacity, pools, locks, individual cores, and I/O. If production traffic really shifted, also test the new mix and enforce separate write criteria.

For a reproducible report, record the following.

1. The pending decision, hypothesis, smallest meaningful difference, and what would refute the claim.
2. Commit, tool versions, topology, configuration, seed, data, permissions, measurement boundaries, and initial state.
3. Load schedule, arrival model, warm-up, measurement duration, repetitions, A/B order, and stop conditions.
4. Counts scheduled, sent, dropped, completed, timed out, retried, and on time. Include invariant violations and starting and ending backlog.
5. Per-operation histograms, uncertainty intervals, resource time series, representative traces, and counterexamples.
6. Conclusions limited to the tested conditions, competing explanations, cost, the smallest useful next change, and rollback criteria.
