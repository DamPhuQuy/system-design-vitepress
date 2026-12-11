
<a id="sec-26-6"></a>

### 26.6. Measure delivery without rewarding busywork

The [DORA metrics guide](https://dora.dev/guides/dora-metrics/) describes five delivery measures. Older references often show four. The [history of the measures](https://dora.dev/insights/dora-metrics-history/) explains the narrower recovery question and the addition of deployment rework. DORA groups the first three below under throughput and the last two under instability.

Start with one service and a stable definition of a production deployment. For the example, count a rollout once when it reaches production, including limited exposure. Multiple Pods in the same rollout count once. A separate remedial production rollout counts separately. A rejected staging candidate stays outside that denominator. Label configuration, flag and data-only changes explicitly and publish which ones the series includes. Track customer exposure separately when flags delay release.

| Measure | Local calculation | Important choice |
|---|---|---|
| Deployment frequency | $D/T$ deployments per unit time | Include quiet days. Count a multi-region rollout consistently |
| Change lead time | For change $i$, $t_{\text{first production},i}-t_{\text{commit},i}$ | Define the commit timestamp, how a squash or batch maps to changes and what happens to unreleased work |
| Failed deployment recovery time | For failure $j$, $t_{\text{restored},j}-t_{\text{failure},j}$ | Record deployment, first impact, detection and verified recovery. Here the clock starts at failure. Document any different convention |
| Change fail rate | $F/D$, where $F$ counts deployments requiring immediate intervention | Count a failed rollout once even if it causes several incidents |
| Deployment rework rate | $R/D$, where $R$ counts unplanned deployments prompted by a production incident | Identify the remedial deployments themselves. Routine planned maintenance has a different cause |

In four calendar weeks a team deploys 20 times. Two deployments require immediate intervention. One needs one corrective deployment and the other needs three. All four corrections are among the 20. Frequency is five per week, change fail rate is 10% and deployment rework rate is 20%. A corrective deployment can itself fail. The two fractions can overlap. Their sum need not equal one.

For five commits first released in one batch, suppose lead times are 2, 3, 4, 5 and 50 hours. The median is four hours and the mean is 12.8. Show the distribution and the age of work still waiting. If only fast changes ship, measured lead time can fall while the oldest unshipped work gets older.

Suppose deployment-related failures recover in 12 and 48 minutes. Their mean is 30 minutes across two observations. Show both values and the count. If a third incident remains open, report its age separately. With no failed deployments, recovery time is unobserved. With no deployments, both fractions have zero denominators. A provider outage unrelated to a deployment still affects the user SLO and incident history. Keep its recovery time in that wider series.

**Build a defensible dataset.** Join commit IDs to artifact digests, digests to deployment IDs, and incident IDs to triggering and remedial deployments. Preserve many-to-many relationships. Count distinct deployments before joining per-commit rows or a large batch can dominate the failure fraction. Keep unattributed incidents visible. Use UTC and a fixed observation window. Flag recent deployments whose failure classification can still change. A recovery or corrective deployment may fall in a later reporting period. Publish whether you group by deployment date or follow a cohort to completion.

Use the measures to investigate one team’s process over time. A team can inflate frequency by splitting empty changes, improve apparent recovery by closing incidents early or hide rework by relabeling fixes. Pair the delivery series with user outcomes, error-budget consumption, escaped defects and on-call load. Resist ranking individuals or unrelated services by these numbers.

#### Transfer exercise

A customer permits deployments only on Tuesdays, runs an older database schema and prohibits outbound CI connections from its network. Your team merges daily. Lead time rises while build duration stays constant. Propose an authorized artifact transfer, local verification, compatibility test and return channel for sanitized evidence. Show how you distinguish waiting for the window from engineering delay. What happens if a critical rollback is needed on Wednesday?

A defensible answer gives the customer a locally verifiable release bundle, trusted verification material obtained independently, a documented compatibility range and the previous compatible artifact. The customer rehearses deployment and reversal offline. Agree on an emergency authority and evidence format in advance. If no Wednesday change is permitted, identify an already authorized containment action and state what risk remains. Track both internal candidate readiness and actual customer deployment. A successful internal build cannot close the customer’s incident.

[Chapter 26 overview](#ch-26) · [Role paths](#sec-24-4) · [Contents](#contents)
