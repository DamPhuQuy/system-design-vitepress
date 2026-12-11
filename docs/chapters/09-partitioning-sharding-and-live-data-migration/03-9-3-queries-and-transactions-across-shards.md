
<a id="sec-9-3"></a>

### 9.3. Queries and transactions across shards

For the 20 newest papers nationwide, request up to 20 eligible papers per shard and merge in a common global order such as `(published_at, global_id)`. A paper ranked 21st locally already has at least 20 papers ahead of it globally. It cannot make the top 20.

This proof requires identical filters, deterministic ordering, and one owner per result. Applying permissions or deduplicating after the merge may require fetching more. Shards may also reflect different points in time. For a popular page, consider precomputing a read table and displaying its age.

Keep a class, its seat count, enrollments, and operation IDs together where possible. Use global IDs or explicitly scoped identifier pairs. A unique index per shard cannot detect duplicate emails across shards. A single account authority can settle those conflicts.

For atomic changes across owners, **two-phase commit** (2PC) first asks participants to prepare and persist enough state to honor their vote. The coordinator can commit only if all required participants agree. It records the final decision and informs them. A prepared participant that lacks the decision may hold locks during recovery. Agreeing on a replicated log and committing a transaction across participants solve separate problems. Use 2PC only with infrastructure support and tests for failure between phases.

Suppose both participants vote yes. The coordinator durably records commit, tells A, then loses contact with B. B cannot tell that A has committed. If B rolls back on timeout, the two decisions diverge. B must recover the decision through the protocol, which can involve waiting. Monitor the age of prepared transactions, lock hold times, and recoverability of the decision log. 2PC makes participants commit or abort together. Global isolation still depends on how they coordinate reads, writes, and locks. See [Gray and Lamport, Consensus on Transaction Commit](https://www.microsoft.com/en-us/research/publication/consensus-on-transaction-commit/) and [PostgreSQL PREPARE TRANSACTION](https://www.postgresql.org/docs/current/sql-prepare-transaction.html).

If the business permits intermediate states, a **saga** divides the work into local transactions with compensating actions. Hold a seat until a deadline, await payment confirmation, then confirm or release the seat. Decide whether to refund or escalate a payment that succeeds after expiry. Specify operation keys, legal transitions, reconciliation, and who handles failed compensation. A refund records another event. The original charge stays in the history.

Suppose the ticket service emails a ticket as soon as it sees a hold. If payment fails, the student already has a seemingly valid ticket. Issue tickets only from confirmed state, check versions on transitions, and record compensation. If no party may observe intermediate states, revisit ownership boundaries before choosing a saga. See [Garcia-Molina and Salem, Sagas](https://doi.org/10.1145/38713.38742).
