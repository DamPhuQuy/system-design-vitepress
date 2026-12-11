
<a id="sec-24-3"></a>

### 24.3. Grade the evidence

Use this rubric to review one project. Record the independence level from the study plan separately for each row. Give zero for missing work, half credit for an explanation without evidence, and full credit when someone else can reproduce or challenge the result. State hardware limits. Resolve serious invariant violations before claiming readiness, regardless of score.

| Skill | Points | Evidence |
|---|---:|---|
| Requirements and correctness | 20 | Invariants, counterexamples, write paths, reconciliation |
| Workload modeling | 15 | Units, sensitivity, predictions against observations |
| Architecture | 15 | Ownership, failure points, alternatives, removable parts |
| Diagnosis | 15 | User indicator, dashboard, query, trace, blind spots |
| Testing | 15 | Representative traffic, repetition, uncertainty, failure checks |
| Recovery and protection | 15 | Restore, access checks, failover or stated limits |
| Cost and communication | 5 | Unit costs, decision record, usable runbook |

For a final oral exam, ask someone to change one constraint midway. They might halve the budget, double database latency, forbid stale reads, remove a region, or require deletion from every derived copy. Take ten minutes without notes. State what still holds, recalculate one limit, update the diagram, and identify missing evidence. Then check which assumption you forgot.
