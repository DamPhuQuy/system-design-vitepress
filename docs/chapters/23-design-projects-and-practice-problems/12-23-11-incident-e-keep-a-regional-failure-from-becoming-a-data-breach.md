
<a id="sec-23-11"></a>

### 23.11. Incident E. Keep a regional failure from becoming a data breach

This is a paper exercise with invented observations. It combines the mechanisms in [8.7](#sec-8-7), [13.8](#sec-13-8) and [14.6](#sec-14-6). Read one row at a time. Before uncovering the next row, write an action you can reverse, a condition that would make it unsafe and a measurement you need immediately.

A payroll service runs in East and West. Three voters control write authority, one in each region and one at a third site. A majority can advance the authority epoch. The payment ledger is a separate service. It can persist a minimum acceptable epoch per payroll run and compare it atomically on every mutation. Verify that this protection is active before allowing a successor to write. A payment provider accepts idempotency keys for 24 hours.

A user may browse a previously authorized summary for up to 20 seconds after the last authoritative check. Every new export requires current authorization at delivery. An export job can run for minutes. Legacy clients already hold direct object links valid for ten minutes. Decide whether the stated promise is achievable.

| Time | Observation |
|---|---|
| 09:00:00 | West validates an administrator at generation 17. A West worker holds epoch 91 for payroll run R. It sends payment P and stalls before recording a receipt. |
| 09:00:04 | East and the third voter can communicate. West loses the authority path but still serves browsers and can reach the payment provider. |
| 09:00:06 | East acknowledges global logout and commits generation 18. West misses the notification. |
| 09:00:10 | East acquires epoch 92. The ledger still reports minimum epoch 91. A replacement worker wants to retry P with a fresh UUID. |
| 09:00:14 | Report calls to West take two seconds. East clients generate 300 original report operations/s and average 2.5 attempted calls per operation. Both report and payroll handlers share 120 outbound permits. |
| 09:00:21 | West serves a cached summary and a queued export finishes. The old worker wakes up. |
| 09:02:00 | Links recover. A delayed generation 17 response arrives. A direct download link still works. |

Submit the following before reading the review.

1. Draw separate paths for authority, money, authorization and bytes. Which remain reachable at 09:00:04?
2. For each action at 09:00:10 and 09:00:21, decide whether to allow, hold, reject or reconcile. Locate the last enforcement point that can actually stop the effect.
3. Estimate offered report attempts and the concurrency they would demand if each held a permit for two seconds. Explain why this estimate can exceed observed concurrency. Give a reversible containment order.
4. Write a repair timeline after reconnection. Specify the evidence required before reopening exports, retries and ordinary traffic.
5. Change one assumption. The provider now forgets keys after 30 seconds and has no lookup by intent. Which guarantee can you still make?

For hands-on transfer, implement one cut in your own stack. Pause a worker immediately before its final effect. Change authority or authorization while it waits. Release the worker. Inspect the ledger, object access log or recipient receipt independently. A refusal recorded by an upstream gateway cannot establish what an already-running worker did.

[Review incident E](#answer-e)
