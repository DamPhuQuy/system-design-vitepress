
<a id="sec-27-8"></a>

### 27.8. Learn from incidents and rehearse recovery

Choose review triggers in advance. Include data integrity threats, expensive near misses, repeated pages, failed recovery or unusually large budget loss. A blameless review asks what information, incentives and controls made the actions reasonable at the time. It still assigns clear ownership for repairs. See [Google’s postmortem practice](https://sre.google/sre-book/postmortem-culture/).

Write the impact range and denominator first. Separate the initiating event, latent conditions, propagation, detection gaps and recovery friction. Cite time-stamped evidence. Include what contained the damage and one counterfactual you can test. Label uncertain causal claims. “An operator increased concurrency” tells you little until you explain why that looked safe and which shared limit it crossed.

**Worked review.** A report rollout increased concurrency. The staging database had no competing enrollment traffic. Production shared a connection pool. Waiting students retried. The process stayed alive, so its health endpoint remained green. Disabling reports helped, but an old worker configuration continued retrying. Verify each causal link against the configuration diff, lease times, attempt counts and recovery timeline. A coincident database slowdown remains a competing explanation until tested.

| Follow-up | Accountable owner and due date in the exercise | Completion test |
|---|---|---|
| Reserve enrollment capacity and cap report work | Runtime owner, day 7 | Replay the mixed peak with a slow report dependency. Meet the enrollment objective and report rejected work |
| Detect harm at the user boundary | Observability owner, day 5 | Replay the incident and a telemetry outage. Verify correct routing for both and no page on a healthy control |
| Stop stale retries after a pause | Worker owner, day 10 | Pause during active work, restart an old worker in isolation and check that no forbidden effects escape |
| Repair handoff instructions | Duty lead, next rotation | A new lead locates the stale configuration and safely contains it without prompting |

Rank actions by expected harm avoided and effort, track overdue items and verify the change under recurrence. A merged patch establishes deployment progress. The repeat experiment establishes whether the protection worked.

#### Recovery exercise. Lose the primary operating path

Arrange an isolated rehearsal with synthetic data. One facilitator controls the fault and an independent observer owns the stop decision. Record normal behavior, a bounded scope, automatic expiry, cleanup and a recovery path independent of the component under test. Stop if impact escapes the environment, evidence disappears beyond the agreed limit or recovery authority becomes ambiguous. Start on paper if isolation is uncertain.

1. Record a series of known committed markers and a separate list of accepted intents. Set a recovery time objective of 40 minutes and a recovery point objective of five minutes. Define recovery as successful authorized reads and writes with correct permissions, one writer and verified pending work.
2. Simulate loss at 10:00. Make the normal dashboard and primary operator unavailable. Use alternate communications and credentials. Restore into a separate namespace with outbound notifications disabled. Include keys, configuration and object references.
3. Reveal that the latest usable continuous marker is 09:53. Reads return at 10:24, but a permission test fails. Correct writes and authorization pass at 10:37. Pending work is verified and authority confirmed at 10:44.
4. Issue an internal handoff before the final check. Have the incoming lead decide when to reopen. Inventory missing intents and any effects already delivered after the restored point. Re-enable sending only after reconciliation.

**Grade the drill.** Under these assumptions, recovered state trails by seven minutes and verified recovery took 44 minutes. Both objectives failed. A green read at 10:24 proves neither. Marker spacing can add uncertainty, and time loss alone gives no count of lost records. Rehearse again after changing backup continuity or recovery sequencing. Compare the slowest step, missing records and user-visible completion. Keep the failed report.
