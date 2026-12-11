
<a id="sec-28-3"></a>

### 28.3. Translate the promise into acceptance tests

Agree on eligibility **before** showing suggestions. In this case an eligible unit is a newly opened course-support case in the two departments during staffed pilot shifts. Include incomplete cases, later transfers, service outages, overrides and abstentions. Assign the shift at intake. Exclude synthetic tests by a predeclared flag. Reopened cases retain their original unit. Preserve counts and reasons for every exclusion.

A timely, correct handoff requires acceptance by an eligible receiving team within 15 elapsed minutes of intake, with no correction for misrouting during the next 24 hours. Freeze each cohort only after all cases have had their full observation window. Audit accepted-but-wrong cases against sampled records. A simple transfer count misses errors that nobody corrected.

| Given | When | Required observation |
|---|---|---|
| Valid course and one responsible team | Clerk accepts the suggestion | The source records the intended team once and the clerk sees the confirmed version |
| No course code | The screen loads | Clerk sees the missing input and can use the existing clarification path |
| Ticket changed after suggestion | Clerk tries to confirm | Source rejects stale intent or revalidates atomically. UI shows the newer state before another decision |
| Same local ID in another department | Clerk tries to open it without entitlement | Neither result, snippet, count nor log reveals the other department’s content |
| Source commits but the reply disappears | Clerk retries | One assignment remains. A status lookup resolves uncertainty or the UI marks the result pending reconciliation |
| Model, network or connector is unavailable | A new case arrives | The original queue remains usable. The case still appears in the pilot denominator |

These are executable claims. Attach each to a fixture, an observation at the authority and a named reviewer. A screenshot of a successful button click cannot establish whether the source committed twice.

Decide which failures stop the pilot immediately. Here an unauthorized disclosure, a duplicate external mutation or a lost case stops the affected path. Faster handling cannot compensate. A low suggestion acceptance rate triggers investigation. It may reflect weak suggestions, good clerk judgment or poor screen placement.
