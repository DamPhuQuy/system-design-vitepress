
<a id="sec-27-7"></a>

### 27.7. Command an incident and communicate uncertainty

**Rehearse before reading the review.** Run `python3 27-sre/rehearse.py --out my-incident`. Read only `observer.csv` up to the first sign of trouble. Decide whether to contain, what to tell users and what remains unknown. Advance one minute at a time. Record when you would declare service recovery and when you would allow the next release.

Run `python3 27-sre/rehearse.py --action wait --out my-control` for the alternative. Compare the two audit files after committing to a decision. The missing checkpoint makes several minutes uncertain even after intervention. The comparison uses a synthetic failure schedule. It illustrates how to measure avoided harm under explicit assumptions.

To inspect the incident visually, run `python3 27-sre/replay_dashboard.py --keep` with Prometheus and promtool installed. Add the printed loopback URL to a local Grafana instance that can reach it, import `27-sre/dashboard.json` and select the temporary source. The replay checks all six panel queries. Historical queries and rule unit tests do not deliver a page. Test notification routing separately in an authorized practice channel.

Declare an incident when coordinated action will reduce harm. Set severity by current and plausible impact, urgency and uncertainty. An unquantified cross-tenant exposure can warrant a faster response than a large increase in harmless retries. Reclassify as evidence arrives. Agree locally on notification duties and update cadence. See [incident response](https://sre.google/workbook/incident-response/) and [managing incidents](https://sre.google/sre-book/managing-incidents/).

| Role | Decision or output |
|---|---|
| Incident commander | Sets the immediate objective, assigns work, resolves conflicting changes and confirms transfers of command |
| Operations lead | Coordinates the people changing the system, records each change, expected signal, stop time and reversal |
| Communications lead | Sends audience-appropriate impact updates, support guidance and the next update time |
| Scribe | Maintains a timestamped decision log with evidence links, unknowns and owners |

In a small team one person can combine roles. If the commander must debug directly, explicitly delegate coordination first when resources permit. Keep a shared document and a fallback channel outside the affected system. Protect sensitive evidence in restricted storage. Use a single agreed clock for the incident log and record uncertainty when ordering events from different systems.

#### Example runbook. Registration confirmations miss their deadline

**Trigger and scope.** The registration page fires or support reports uncertain outcomes. The registration primary owns first response. The exercise assumes a tested switch that pauses new submissions for one campus while leaving status lookup available. Replace every control below with the actual, reviewed procedure for your deployment before attaching this runbook to a pager.

1. **Confirm harm.** Compare the last five minutes with the same campus’s baseline. Count distinct eligible intents, timely correct decisions, unresolved outcomes and known violations. Use an external test account and an independent database check. Record query time, replica freshness and blind spots. If telemetry is absent, contact the monitoring owner and use the alternate path.
2. **Contain unsafe writes.** If duplicate ownership or uncertain authority is credible, pause affected writes through the scoped control. Confirm the pause from outside and account for already admitted work. Escalate to the data owner. Never clear records or bulk-replay ambiguous operations to improve a graph.
3. **If correctness holds but capacity falls**, pause related rollout changes, limit optional reports and retries, and preserve status lookup. Compare pool acquisition, lock waits, query time and external spans. If a compatible rollback is justified, name one operator and an observation interval. Avoid concurrent unrelated interventions.
4. **Evaluate the change.** Compare useful completions, unresolved intents, rejected users and oldest pending age against the prior interval at the observed demand. If harm spreads, reverse the intervention when safe or tighten containment. An empty queue after mass rejection is a failure signal.
5. **Recover in stages.** Verify one writer, reconcile uncertain IDs and run authorized and denied probes. Admit one bounded cohort. Expand only after the agreed representative interval meets latency, correctness and backlog criteria. Keep an owner for every unresolved user outcome and a way to pause again.
6. **Close and follow through.** Record mitigation, verified recovery and remaining repairs separately. Notify support and affected operators. Remove temporary privileges and silences, assign follow-ups and test the revised runbook with someone outside the response.

For a disposable schema with active bookings and an authoritative seat identity, a first independent check might look like this.

```sql
SELECT class_id, seat_id, COUNT(*) AS active_rows
FROM booking
WHERE status = 'active'
GROUP BY class_id, seat_id
HAVING COUNT(*) > 1;
```

Include tenant or term if it forms part of the key. Scope and cost the query before running it on a busy database. An empty result rules out only simultaneous duplicate rows visible in that snapshot. It misses overwritten owners, earlier overlap, invalid confirmations and intents lost before persistence. Reconcile client intent IDs, committed outcomes, event receipts and history. Validate the query with a deliberately conflicting test fixture.

#### Send a useful update

An internal log entry might read as follows.

> 08:47 UTC. North registration. Of 1,200 eligible intents in the last five minutes, 140 lack a confirmed client outcome. Database ownership check pending. Mei paused North writes at 08:46. Sam is verifying the pause and checking in-flight jobs. Keep lookup available. Next decision at 08:52. No recovery estimate yet.

A user-facing update for the same exercise could read as follows.

> Some North campus requests have no visible result yet. We paused new submissions while we check existing requests. Please use the status page before trying again. A timeout leaves your booking status uncertain. We will update you by 09:00 UTC.

Use only guidance that actually works during the incident. Say when you will update even if the cause remains unknown. Keep private records and speculative blame out of public updates.

**Transfer command deliberately.** The outgoing lead summarizes impact, current objective, last change, unsafe actions, open hypotheses, next deadline, people working and communication commitments. The incoming lead repeats the plan and explicitly accepts command. Record the transfer time and announce it. Until acceptance, the outgoing lead retains responsibility.
