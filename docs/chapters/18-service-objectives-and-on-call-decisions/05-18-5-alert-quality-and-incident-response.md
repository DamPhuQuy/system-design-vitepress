
<a id="sec-18-5"></a>

### 18.5. Alert quality and incident response

For duty schedules, incident command, customer updates and verified follow-up, continue to [Chapter 27](#ch-27).

Score fixed windows or distinct incidents. For incidents, merge duplicate notifications, set a detection deadline and match against an independent inventory from probes, complaints and reviews. Let $TP$ count useful alerts matched to incidents, $FP$ false alerts and $FN$ missed incidents. With positive denominators, precision is $TP/(TP+FP)$ and recall is $TP/(TP+FN)$. Eight correct detections, four false alarms and two misses give 66.7% precision and 80% recall. Also track pages per shift, detection delay and time to clear after recovery. If a correct alert offers no useful action, change the channel or automate the response.

For each incident record impact onset $t_0$, detection $t_d$, acknowledgment $t_a$, mitigation $t_m$, verified recovery $t_r$ and the underlying fix $t_f$. Here MTTD averages $t_d-t_0$ and MTTA averages $t_a-t_d$. Define MTTR explicitly. It might average $t_r-t_0$, $t_r-t_d$ or repair time. Include median, p90, the number still open and how you estimated onset. Disclose how unresolved long incidents affect the report.

An incident starts at 20:00. The team detects it at 20:03, acknowledges it at 20:05, mitigates at 20:09, verifies recovery at 20:14 and fixes the cause the next day. Detection takes three minutes, acknowledgment another two, and recovery 14 from onset. If 600 people suffer impact for nine minutes and 100 for the next five, total impact is 5,900 person-minutes. This approximates the integral of affected population over time.

At TủĐề, confirm symptoms externally. When staffing permits, separate coordination, system changes and timeline recording. Pause related rollouts, preserve evidence, limit harmful operations and communicate impact. Prefer reversible interventions. Verify actual user journeys, watch the backlog and reconcile records before closure.

When the budget runs out, reduce risky changes and prioritize recovery and repairs while allowing controlled emergency patches. Agree on decision authority, exceptions, duration and rollout resumption criteria in advance. See the [example error budget policy](https://sre.google/workbook/error-budget-policy/).

Follow [Google SRE on postmortems](https://sre.google/sre-book/postmortem-culture/). Separate observations, inferences, unknowns, contributing conditions and missed detection opportunities. Give each follow-up an owner, deadline, reproducer and completion test. Replace "be more careful" with a verifiable action such as stopping a canary when version-specific timeouts exceed a threshold with sufficient samples, then replaying the failure.

**Exercise.** A 99.95% SLO covers four million operations in 30 days. The opening hour contributes 400,000 attempts and 800 failures. What were the burn and budget share for that hour? Would the fast branch fire if the final five minutes were clean?

The budget is 2,000 failures. A 0.2% failure fraction means a burn of four, yet the hour spent 40% of the budget. The fast branch stays silent. Protect the opening hour with an event objective, cumulative failure alerts and checks of business invariants.
