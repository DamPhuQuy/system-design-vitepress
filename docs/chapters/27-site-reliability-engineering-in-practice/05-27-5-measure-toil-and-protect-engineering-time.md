
<a id="sec-27-5"></a>

### 27.5. Measure toil and protect engineering time

Toil is recurring operational work that people can often eliminate or automate, leaves little lasting improvement and tends to grow with the service. Reviewing a novel failure can require real engineering judgment. Copying the same recovery command into twenty tenant consoles is a likely toil candidate. A long meeting can be wasteful for other reasons.

For two representative weeks, log task category, trigger, active minutes, interruptions, affected tenants, repetition, judgment required and whether a durable change followed. Count a 30-minute call with four engineers as two person-hours. Separate active work from standby coverage. Avoid double counting one hour under multiple categories. Sample nights and busy launches, and record how much work escaped the log.

$$
f_{toil}=\frac{\text{person-hours classified as toil}}{\text{available working person-hours in the same scope and period}}.
$$

State whether leave, training and incident recovery time are included. Compare teams only with compatible definitions. A declining fraction can hide rising absolute hours after hiring. Track both, plus tasks per thousand useful operations where meaningful. Google's internal staffing practices in [Eliminating Toil](https://sre.google/sre-book/eliminating-toil/) and the [workbook](https://sre.google/workbook/eliminating-toil/) provide examples. Choose a local intervention threshold and protect explicit engineering time.

**Decide whether to automate.** A recurring repair takes 12 minutes per occurrence, 50 times a week. A proposed tool leaves three minutes of review per occurrence and needs 1.5 hours/week of upkeep. Net saving is $50(12-3)/60-1.5=6$ person-hours/week. Building and testing takes 42 hours. Simple payback is seven weeks at steady demand. At ten occurrences per week, the net saving is zero. There is no finite labor payback under that assumption.

First ask why the repair exists. Removing a bad default might eliminate the task completely. If automation is justified, start in report-only mode. Compare proposed actions against human decisions. Bound tenant scope, rate, retries and maximum affected records. Use a stable intent key, audit each action, provide a stop control and verify the resulting state independently. Escalate unknown outcomes. Recheck manual exceptions and actual saved time after deployment. An automated repair can spread one bad decision to every tenant in seconds.
