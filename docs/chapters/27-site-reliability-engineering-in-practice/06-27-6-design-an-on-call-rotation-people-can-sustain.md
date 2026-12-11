
<a id="sec-27-6"></a>

### 27.6. Design an on-call rotation people can sustain

A page is a request to interrupt someone now. State the user impact, urgency, action the recipient can take, owner and escalation deadline. Route work that can safely wait to a ticket. Group duplicate symptoms without hiding distinct tenants or failures. Test contact routes through an independent channel. See [Google’s on-call workbook](https://sre.google/workbook/on-call/).

Build the schedule around competent responders, recovery time, availability and actual page distribution. For a continuously staffed primary and secondary role, each week requires $2\times168=336$ person-hours of **coverage**. With eight equally qualified people and perfect availability, that averages 42 standby hours per person per week across a complete rotation. With two absent it rises to 56. This arithmetic cannot certify that the rota works. Two unavailable specialists, consecutive night interruptions or a single shared communications outage can defeat it.

Track distinct incidents, pages, actionable pages, pages that woke someone, active response minutes, handoffs, escalations and the worst shift. Inspect clusters as well as means. A quiet average can hide repeated disruption to one time zone. Make relief and swaps explicit. Let an exhausted responder request replacement. Define who absorbs project work after overnight response.

**Example routing agreement.** A credible duplicate allocation or active privacy incident immediately pages the service owner and appropriate specialist. Sustained loss of timely confirmations pages the primary. If unacknowledged in five minutes, notify the backup through a separate route. Escalate earlier when waiting would exceed the mitigation deadline. Slow storage growth with weeks of headroom creates a dated ticket. A missing heartbeat routes to the owner of the alert path. Test all branches with clearly labeled exercises.

Before a solo shift, shadow a responder, lead a practice incident, demonstrate access and perform a handoff. At the start of a shift, read active incidents, risky changes, silences and their expiries, missing telemetry, degraded redundancy and outstanding checks. At shift end, explicitly transfer open work. If a small team cannot sustain 24-hour coverage, narrow support commitments or arrange shared qualified coverage and disclose the limitation.
