
<a id="sec-27-9"></a>

### 27.9. Run a reliability review and defend the next investment

Review open incidents and change risk at a cadence suited to the service. A weekly review can decide what to ship or defer. A longer review can revisit objectives, architecture, staffing and whether support should expand. Invite people who can change those decisions. Send raw evidence beforehand.

Bring a one-page record.

| Question | Evidence | Decision |
|---|---|---|
| Who experienced harm? | Journey and cohort counts, unknowns, budget trend, support reports | Repair coverage, reduce exposure or continue |
| What could fail next? | Capacity forecast under loss, expiring dependencies, restore gaps, unresolved authority | Fund one mitigation with owner and verification date |
| Can the team sustain the work? | Toil hours, interruptions by shift, overdue actions, upcoming absences | Eliminate demand, adjust coverage or reduce scope |
| Did prior work help? | Replayed failures, control workload, actual savings and residual harms | Keep, revise or retire a control |

**Final assignment.** Take a service another person can operate. If working alone, use a fresh environment and keep a dated log of every hint. Submit its service record, a readiness decision, a budget decision under missing data, a duty schedule with one absence, a timed incident log, a corrected runbook and one verified engineering change. Attach the inputs needed to reproduce the calculations.

Then remove one assumption. Make the usual identity path unavailable during restore, let alerts arrive late, or move all failures into a small campus that vanishes in the aggregate. Ask a different operator to run the changed case. Pass when the operator can discover harm, contain it within authority, preserve evidence, transfer responsibility and demonstrate what recovered. An unresolved correctness violation, an unreachable escalation path or an untested fix stays open even if every dashboard is green.

[Chapter 27 overview](#ch-27) · [Role paths](#sec-24-4) · [Contents](#contents)
