
<a id="sec-22-7"></a>

### 22.7. A worked architecture decision record

When a customer controls infrastructure or data access, combine this decision record with the [workflow discovery](#sec-28-2) and [acceptance tests](#sec-28-3).

**Decision.** Use a transactional outbox for catalog changes. Two engineers already run PostgreSQL. Each record has an ID and increasing version. Replays are legal. Search must expose 95% of new versions within 60 seconds of source commit. A separate incident agreement covers a 15-minute partner outage.

Polling by `updated_at` looks cheap. Equal timestamps, clock skew, and late commits can hide changes. An ID tie-breaker fixes equal sort keys. It leaves late commits and hard deletes unresolved. Reject polling unless reconciliation meets the contract.

Write an outbox event in the same transaction, including deletions. Lease work, mark completion after a valid response, and make the destination accept updates by version. Retain deletion markers long enough to prevent resurrection. Compare source and destination versions after restore. This option lets the team test crash points locally. It costs extra writes, cleanup, and backlog monitoring.

Reconsider change data capture (CDC) and a retained log when independent consumers need long replay or measured polling and write costs exceed budget. Connect the initial snapshot to a log position without gaps. Plan schema changes and monitor retained logs when readers stall. A row change can omit business intent. CDC can transport the outbox itself when consumers need both.

**Acceptance and rollback.** Kill the worker near publication. Duplicate and reorder updates and deletes. Slow the partner. Compare snapshots at a common position and measure job age. Trial CDC against a separate projection. Switch reads only after reconciliation. Keep the old path available without duplicating external effects. Assign a data owner to recheck after each schema change.

Read [PostgreSQL on logical decoding](https://www.postgresql.org/docs/current/logicaldecoding-explanation.html). Explain why a destination must tolerate replay if a crash moves the saved position backward.
