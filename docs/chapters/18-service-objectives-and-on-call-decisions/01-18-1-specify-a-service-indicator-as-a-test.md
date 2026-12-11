
<a id="sec-18-1"></a>

### 18.1. Specify a service indicator as a test

A **service level indicator (SLI)** measures some aspect of service. A **service level objective (SLO)** sets a target for that indicator over a defined population and window. A **service level agreement (SLA)** sets terms with users and may specify its own calculations, exclusions and consequences for a breach. The **error budget** is the amount of failure or bad time the SLO permits. Choose a target based on user harm, what you can measure, the cost of improvement and your ability to intervene. The 99.9% examples here are exercises.

The [Google SRE Workbook on implementing SLOs](https://sre.google/workbook/implementing-slos/) distinguishes what you want to know from how you measure it. CDN 2xx logs might approximate whether a student opened page one of the correct version. They miss PDF decoding failures. Match a sample to browser render events to estimate the discrepancy. Report missing observations too. Given $N>0$ total events, $G$ confirmed good and $M$ unknown, the true fraction lies in $[G/N,(G+M)/N]$ if known classifications are correct. If the interval straddles the target, the evidence is inconclusive.

| Journey | Eligible unit | Good outcome | Cross-check |
|---|---|---|---|
| Catalog | One real open action, grouping retries | Authorized, fresh enough and within 200 ms at the chosen boundary | Browser data against proxy |
| Enrollment | One identifiable intent | Durable confirmation or correct refusal by deadline | Duplicate seats and confirmations without records |
| Transcoding | One durably accepted job due during the window | Output readable by deadline | Include unfinished overdue jobs |
| Search | One change old enough to check | Verification query sees the correct version | Per-shard lag and deleted documents |
| Notification | One intended recipient of an event | Device acknowledgment in time if required | Distinguish broker, provider and device receipt |

Close a cohort by due time or allow enough time to evaluate everyone who started in the period. Keep unfinished work in scope. For search, freshness lag can be $t_{\mathrm{visible}}-t_{\mathrm{commit}}$. Completeness is the number of correct visible items divided by the expected count at the same source processing watermark. Inject periodic test changes to distinguish an idle source from a stalled pipeline. Investigate every authorization or capacity violation even if the overall error budget looks healthy.

With polling, first observed visibility is an upper bound on actual time to visibility if the result stays visible. A miss at second two and a hit at second seven put the lag in $(2,7]$ seconds. You cannot tell whether it met five seconds. Probe at the deadline or timestamp the change at the destination and verify from the reader. Count regressions separately if older versions can reappear. Receipt of a change data capture offset alone says little about whether the index can serve the change.

**Choose targets from consequences.** People downloading invoices may tolerate a few seconds. The reconciliation team needs every invoice correct before closing the books. Define an interactive SLI per open, a batch SLI per invoice due and an invariant against duplicate payment obligations. Ask what users do when results are late. Measure current performance, price several targets and schedule a review. Leave a margin between internal objectives and contractual deadlines when the two use comparable boundaries. Percentages with different denominators cannot establish that margin.

Give another team enough detail to reproduce the measurement. Specify the owner, journey, operation identity, start and end, clock, justified exclusions, retry grouping, exact threshold behavior, window, primary source, independent check, missing-data policy, breach response and review date. Ask two people to grade ten records including a timeout, cancellation, retry and missing outcome. If they disagree on the denominator, fix the contract before tuning alerts.
