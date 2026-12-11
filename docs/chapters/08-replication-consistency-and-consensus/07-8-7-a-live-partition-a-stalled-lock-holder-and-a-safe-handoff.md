
<a id="sec-8-7"></a>

### 8.7. A live partition, a stalled lock holder and a safe handoff

A booking service runs in two regions. West has voters A and B. East has voter C, the current leader. All three protect one allocation log. Each region also serves a local catalog. East loses its links to West. Students can still reach both regions. A separate route lets an East worker reach the shared document store. Which calls should still work?

Draw **three paths**. Clients reach an API. Voters exchange messages to agree on writes. Workers reach a destination that applies effects. A connectivity test on one path says little about the others. Real outages can break one direction, one dependency or one group of clients.

#### Play the incident forward

| Time in this example | What happens | What the operator can conclude |
|---|---|---|
| 09:00:00 | C accepts an intent. The reply disappears as links fail | The client has an unknown outcome. Record the intent key |
| 09:00:01 | All three local health endpoints answer. C can reach neither peer | Process health gives no evidence of current quorum authority |
| 09:00:04 | A and B complete a valid election and establish a commit path | West can resume authoritative operations under the protocol. Two reachable processes alone would be insufficient |
| 09:00:06 | An East client asks whether its earlier booking committed | A stale local miss cannot settle this question. Forward to the authority if reachable, otherwise report the uncertainty and offer a safe retry |
| 09:00:10 | A stalled East worker resumes an old publication request | The destination must enforce who can still publish, even while C cannot commit any new log entries |
| 09:02:00 | Links recover | Let the protocol reconcile the log. Verify applied positions, acknowledged intents and external effects before restoring normal routing |

The lost reply has two plausible histories. If C had already committed the booking under the protocol, a valid successor must preserve it. If the entry remained uncommitted it might survive or disappear. Resolve the intent against the current authority using the same key and an atomic deduplication rule. A single negative lookup can race an outstanding attempt. Keep external effects behind committed state, for example through an outbox.

For a concrete implementation compare [etcd under network partition](https://etcd.io/docs/v3.6/op-guide/failures/) with its [API guarantees](https://etcd.io/docs/v3.6/learning/api_guarantees/). Check the read mode. A local read that is allowed to lag can succeed where a linearizable read cannot. Beware terminology. The meaning of an etcd “serializable” read differs from SQL transaction isolation.

#### Write a policy per operation

| Request on the isolated side | Response | Cost or condition |
|---|---|---|
| Browse public course descriptions | Serve a dated snapshot within the product's staleness policy | Suppress freshness claims if the age is unknown |
| Claim the last globally shared seat | Route to proven authority or return temporary unavailability | Some users lose write access. Never turn a timeout into “sold out” |
| Submit a wait-list intent | Acknowledge pending status only after the promised durable write succeeds | Define deduplication, merge order and loss assumptions. Local clocks alone cannot guarantee a global first-come order |
| Download restricted material after a possible revocation | Deny or defer if the required authorization freshness cannot be proved | The user may lose legitimate access during the partition |

The CAP impossibility in 8.4 concerns operations with a particular consistency and response contract. A fast 503 can meet a deadline and still fail CAP availability. A stale catalog is a different contract. CAP does not predict election seconds, p99 or monthly uptime. During normal operation, measure the cost of the extra network round trip separately.

**Change the invariant.** Suppose West exclusively owns seat IDs 1–80 and East owns 81–100. Each has an independent, safe local allocation authority and cannot spend the other's rights. During a cross-region split each can continue selling its own remaining seats if its local authority is healthy. When East runs out, it must stop even if West has ten seats left. To transfer rights, first remove them durably from the old spendable set, then activate the transfer once at the destination with a unique transfer ID. A lost transfer can strand capacity. A timeout that blindly restores the old rights can oversell. The system no longer offers a globally available “claim any remaining seat” operation.

**Change the topology.** If West instead loses both voters, East's single voter cannot form a majority. Three voters in a 2+1 placement tolerate one voter loss. Only one of the two possible region losses leaves a majority. State the precise failure you can survive.

#### Decide whether a distributed lock belongs here

Start with the smallest authority that can enforce the rule.

- For one booking in PostgreSQL, put a unique constraint or conditional update beside the data. Keep the whole decision in a short transaction.
- For parallel job consumption, claim distinct jobs atomically. PostgreSQL's [SKIP LOCKED](https://www.postgresql.org/docs/current/sql-select.html) can help independent workers skip busy rows. Skipping the locked last seat could falsely suggest no seats exist. Skipping a job repeatedly can starve it. Monitor age.
- For duplicate computation that merely wastes CPU, a best-effort lease can be adequate. Let competing attempts compute and make publication conditional.
- For a single active publisher across processes, first ask whether the destination supports conditional writes. Add coordination only when the invariant spans an ownership interval the destination cannot already manage. If the destination cannot reject stale work, a lease alone cannot make the external effect safe.

A **lease** grants temporary ownership under the coordinator's rules. Renewal failure tells a client to stop taking work. A paused JVM, a delayed packet or an already queued write can outlive that decision. Checking the lease immediately before sending leaves a gap between check and effect. A unique random owner ID can prevent a stale unlock from deleting a successor's lock if compared atomically. It supplies no ordering by itself.

A **fencing token** is an ordered ownership generation. A trusted authority issues increasing generations for a resource, including across failover. The destination checks the generation atomically with the mutation. If the contract forbids the old owner as soon as handoff completes, install the new generation at every protected destination before declaring handoff complete. Stop or reconcile on partial installation. Never reset a counter to an old value while earlier requests may still arrive. Restrict who can advance the generation and who can write. Multiple operations in one generation may still need per-operation IDs and sequence checks.

A coordinator can protect its own state with a transaction that checks lock ownership. It cannot automatically protect a second database, an object store or an email provider. See [Chubby's sequencers](https://research.google/pubs/the-chubby-lock-service-for-loosely-coupled-distributed-systems/) and [etcd concurrency APIs](https://etcd.io/docs/v3.6/dev-guide/api_concurrency_reference_v3/).

#### Lab. Watch a stale write wait and then lose authority

Open two interactive PostgreSQL sessions, A and B, in the same disposable database. Use the default Read Committed isolation and ordinary autocommit outside explicit transactions. In A, create a resource. Imagine A then pauses while carrying generation 41.

```sql
CREATE TABLE publication_lab (
    id integer PRIMARY KEY,
    generation bigint NOT NULL,
    body text NOT NULL
);
INSERT INTO publication_lab VALUES (1, 41, 'original');
```

In B, begin handoff. Leave this transaction open briefly for the experiment.

```sql
BEGIN;
UPDATE publication_lab SET generation = 42
WHERE id = 1 AND generation = 41 RETURNING generation;
```

In A, submit the delayed write. Keep B uncommitted. A should wait.

```sql
UPDATE publication_lab SET body = 'late A'
WHERE id = 1 AND generation = 41 RETURNING *;
```

In B, identify the blocked backend, then commit.

```sql
SELECT pid, wait_event_type, wait_event, pg_blocking_pids(pid) AS blockers
FROM pg_stat_activity
WHERE pg_backend_pid() = ANY(pg_blocking_pids(pid));
COMMIT;
SELECT * FROM publication_lab;
```

A returns zero rows. The body remains `original` at generation 42 even though B has not yet published a new body. At Read Committed the competing updater waits for the row and rechecks its predicate against the committed replacement. Treat zero rows as lost authority or missing state. Stop and inspect instead of silently claiming success. A higher isolation level may produce a serialization error. See [PostgreSQL isolation](https://www.postgresql.org/docs/current/transaction-iso.html) and [blocking information](https://www.postgresql.org/docs/current/functions-info.html).

Try three variations. Recreate the fixture in a fresh schema for each. After B releases its lock, wait for A to finish before checking the final row again. The first read in B can race A.

1. Roll B back. A can succeed. B must never advertise handoff before the fence commits.
2. Remove the generation predicate from A. Commit B. A can overwrite the body while the row still says 42. The stored generation alone proves little if any writer ignores it.
3. In A set `SET lock_timeout = '500ms';` before its update. Hold B for longer. A now sees a lock timeout instead of a stale-generation result. Wait for A to finish before reading the final row. Reset the setting with `RESET lock_timeout;`. If using an explicit transaction, roll back the failed transaction first. Distinguish contention, lost authority and unknown commit outcomes in your metrics.

The exercise models one enforced destination. The fixed numbers stand in for an allocator. It neither elects a leader nor tests network isolation. If A had locked the row before B, A could finish first. Define handoff at the committed fence so that ordering has an explicit meaning.

#### A correct lock can still take down the service

If a single hot resource remains exclusively locked for mean time $h$ seconds per completed operation, an ideal saturated serial path completes at most about $1/h$ operations/s. Include any remote call inside the lock. At 25 ms the ceiling is 40/s. If 70/s arrive for ten seconds, about 300 more operations accumulate or leave without service under this steady-rate estimate. Adding workers can consume every connection while the hot row still advances at 40/s. A waiting request may time out and join again as a retry.

Measure acquisition wait, time held, attempts per intent, timeout count, useful commits, pool wait and the age of the oldest waiter. Separate acquisition from execution. Compare one hot key with evenly spread keys at the same offered rate. Inspect blocker chains and long transactions. Sample keys in restricted diagnostic logs if needed. Avoid an unbounded series per key.

Move independent computation outside the transaction and revalidate its inputs on commit. Acquire multiple locks in a consistent order to reduce deadlocks. Bound waiting by the remaining deadline. Admit only a limited number of contenders per hot resource. Preserve fairness across tenants. A queue that wakes one successor can reduce a simultaneous rush to reacquire a released lock. Splitting the lock works only if the protected invariant splits too. Compare [PostgreSQL explicit locking](https://www.postgresql.org/docs/current/explicit-locking.html) and [ZooKeeper's predecessor-watch lock recipe](https://zookeeper.apache.org/doc/current/recipes.html#sc_recipes_Locks).

**Transfer test.** Your team proposes tripling the lease duration after observing stale writes. Give one benefit, one cost and one counterexample. A longer lease can survive more pauses without reassignment. It also delays recovery from a genuinely dead holder. Any finite lease can still expire before an arbitrarily delayed write arrives. Verify the destination fence and test old writes both before and after the successor's first business mutation.

[Apply this to the regional incident](#sec-23-11) · [Contents](#contents)
