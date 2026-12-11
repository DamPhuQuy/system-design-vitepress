
<a id="sec-28-7"></a>

### 28.7. Evaluate a pilot without hiding failures

Separate technical reliability, workflow quality and adoption. A service can answer quickly while sending cases to the wrong team. A good suggestion can go unused because clerks must retype it. Count the original population before filtering by tool use.

Start in shadow mode. Generate suggestions without exposing them or mutating the source. Compare against independently reviewed cases. Shadow results estimate potential quality. They cannot reveal how people behave when they see suggestions.

Then run a limited assisted pilot. Assign comparable groups in advance. If clerks teach one another, randomizing individual tickets may contaminate the comparison. Consider teams or shifts as assignment units. Balance departments, experience, shift and peak periods where practical. Preserve the original assignment in analysis, including outages and people who never opened the feature. Track staffing and concurrent policy changes. If assignment was observational, describe associations and alternative explanations.

For a matured cohort let $N$ count eligible cases, $G$ timely correct handoffs, $U$ unknown outcomes, $E$ cases where staff opened the feature and $A$ cases with a suggestion. Count each case once in each applicable measure.

| Measure | Definition | Why keep it |
|---|---|---|
| Confirmed success | $G/N$ | Conservative outcome when unknowns get no credit |
| Possible success range | $[G/N,(G+U)/N]$ | Shows how far missing labels alone could move the result. This is not a confidence interval |
| Workflow reach | $E/N$ | Low reach can expose access, training or placement problems |
| Suggestion coverage | $A/N$ | Falling coverage can make accuracy on answered cases look better |
| Repeat use | Staff using the feature in two consecutive periods divided by staff eligible in both periods | Distinguishes a one-off demo from recurring use. Account for rotations and leave |
| Cost per confirmed success | Attributable operating and review cost divided by $G$ | Includes manual fallback and rework. Undefined when $G=0$ |

**Decide before reading the interpretation.** Suppose the trial requires an overall improvement of at least five percentage points, no shift losing more than three points, no hard safety failure and an independently operated fallback. These are fictional decision rules. Counts below have complete follow-up.

| Shift | Existing workflow | Assisted group |
|---|---:|---:|
| Day | 384 / 540 | 452 / 540 |
| Night | 36 / 60 | 28 / 60 |
| All | 420 / 600 | 480 / 600 |

Overall confirmed success rises from 70% to 80%. Night falls from 60% to about 46.7%. Hold expansion under the agreed rule. With only 60 night cases per arm and possible shift-level dependence, the table alone cannot establish cause. Check access, missing fields, language mix, hours of receiving teams and exceptions. Compare like shifts and repeat with enough independent assignment units. Use the uncertainty methods in Chapter 20 at the level actually randomized. A thousand tickets from two teams do not create a thousand independent teams.

Suppose only 360 assisted cases used the screen. Reach is 60%. Measuring success only among those 360 changes the question and invites selection bias. Interview nonusers and sample abandoned attempts. If the night shift lacks a needed role, fix the intended access mapping and retest the forbidden case. Granting blanket access would invalidate the security test.

**Estimate value conservatively.** Suppose measured active effort across all eligible cases falls from 8 to 6.5 minutes, including fallback and routine review. At 2,000 cases/month this frees an estimated 50 staff-hours. Ten additional monthly hours for maintenance and audits leave 40. At an illustrative 15 currency units per hour the capacity value is 600. Subtract 240 in recurring infrastructure fees for 360/month before implementation cost. A one-time cost of 2,160 would take six months to recover **if** the time has that realizable value and the effect persists. Freed time may improve service without reducing payroll. Do not claim cash savings without a budget mechanism. Recalculate under the reduced rollout actually permitted.

A short written update could read as follows.

> We recommend holding expansion. Overall timely handoffs improved by ten points, while night performance fell by about thirteen. We do not yet know why. Night staff will retain the original queue. The desk lead will review missed cases with identity support tomorrow. We will report results on Friday before requesting another trial.
