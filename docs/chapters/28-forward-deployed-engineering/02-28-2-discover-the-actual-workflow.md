
<a id="sec-28-2"></a>

### 28.2. Discover the actual workflow

Start with a recent case. Ask the person who did the work to reconstruct it on an approved example. Watch which screen they trust, what they copy, whom they ask and when they leave the official system. Repeat with an exception and with someone on another shift. Obtain permission before observing or recording. The [GOV.UK guide to contextual observation](https://www.gov.uk/service-manual/user-research/contextual-research-and-observation) describes how to study work in its normal setting.

The sponsor sees average resolution time. A clerk can change the first assignment. The receiving team decides whether to accept it. A student waiting for an answer experiences the whole delay. Improving one interval may leave the others unchanged.

| Person | Ask for a concrete example | Decision the answer changes |
|---|---|---|
| Sponsor | Which missed outcome would make you cancel the pilot? | Primary outcome, budget and stop date |
| Day and night clerks | Show the last case you reassigned twice. What information arrived late? | Required fields, override controls and exception path |
| Receiving team | When do you consider a handoff complete? | Acceptance event and definition of correct routing |
| Source maintainer | Show a reopened, merged and deleted ticket in the export | Identity, version rules and reconciliation |
| Security and data owner | Which fields, identities, logs and outbound destinations are permitted? | Deployment location and evidence you may retain |
| Duty operator | Who can turn the feature off at 02:00? Show the last rollback | Release authority, fallback and support hours |

**Build a timeline.** Ticket 814 arrived at 18:00. A clerk first saw it at 18:12, asked for the missing course code at 18:15 and received it at 20:15. The correct team accepted the case at 20:17. The 137 minutes include 120 waiting for information. Even eliminating every other minute would miss a 15-minute objective. Inspect a representative sample before generalizing from this case.

For each step, record the actor, input, action, authority, start and end, exception and evidence source. Separate active handling time from elapsed time. Do not sum overlapping intervals. Mark missing timestamps as unknown. Track a reopened case back to its original identity. Otherwise a team can appear faster simply by closing and reopening difficult tickets.

**Test the premise.** Compare a clearer intake form, a deterministic routing table and an optional model using the same representative cases. The form might help requests with missing information but discourage completion. Include abandonment per started form. A routing table may handle courses with stable ownership. Reserve an expensive classifier for the residual ambiguity only if it improves an outcome enough to justify operating it.

#### Write an engagement brief someone can reject

| Field | Example agreement |
|---|---|
| Decision | At the end of the trial, the service director and operations owner decide whether to expand, revise or stop assisted handoff |
| Scope | Two departments. New course-support requests. Clerks keep final authority. Appeals, anonymous cases and emergencies stay on existing paths |
| Baseline | Reconstruct recent eligible cohorts by shift and department. Audit a sample against receiving-team records |
| First deliverable | One permitted ticket reaches a suggestion screen. The clerk sees missing fields, can correct the suggestion and can finish manually during an outage |
| Exclusions | No automatic assignment, staff ranking, general chatbot or replacement of the source system |
| Dependencies | Source owner supplies version semantics and test identities. Security approves data flow. Operations rehearses disablement |
| Exit | Customer can operate and disable the feature, explain the scorecard and recover outstanding work without the original engineer |

Record unresolved questions beside the brief with an owner, a decision date and the consequence of delay. If nobody can supply authoritative acceptance events, pause claims about faster handoffs. A prototype can still test usability.

**Practice.** A sponsor asks for “95% AI accuracy by Friday.” Write a reply that identifies the unit, decision, failure cost, comparison and evidence available by Friday. A defensible commitment might be an audited error breakdown on a named sample and a demo of the fallback. Reserve production claims until representative labels and an operating path exist.
