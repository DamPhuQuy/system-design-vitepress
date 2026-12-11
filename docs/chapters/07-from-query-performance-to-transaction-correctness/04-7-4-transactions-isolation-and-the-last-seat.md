
<a id="sec-7-4"></a>

### 7.4. Transactions, isolation, and the last seat

Let $C$ be capacity, $E$ the set of enrolled students, and $F$ the free seat count. Every committed state must satisfy

$$
0\le F\le C,\qquad F+|E|=C.
$$

Each class–student pair may occur at most once. A `CHECK (seats_left >= 0)` protects only part of the rule. If A and B both read $F=1$, each writes the absolute value 0 and adds one student. The counter stays nonnegative, yet $F+|E|=2$ for a one-seat class.

ACID distinguishes four guarantees.

- **Atomicity.** If inserting the enrollment fails after decrementing the count, roll back both changes.
- **Consistency.** A valid transaction takes a valid state to another valid state. The database enforces declared constraints. The write protocol must preserve the remaining invariants.
- **Isolation.** Which histories may an application observe when transactions interleave? Wrapping statements in `BEGIN` leaves that question open.
- **Durability.** Which failures can an acknowledged commit survive under the current settings? Local durable storage can survive a process crash yet disappear with the host.

Multiversion concurrency control (MVCC) lets readers see versions appropriate to their snapshots while writers work. Two writers updating one row still contend. Long reads can keep old versions alive and delay cleanup. Watch transaction age, `idle in transaction` sessions, dead tuples, and autovacuum.

| PostgreSQL level | What a reader sees | Consequences |
|---|---|---|
| Read Committed (default) | Each ordinary read takes a new snapshot | Repeated reads may differ. A conflicting UPDATE waits for the earlier writer and rechecks its condition on the updated version |
| Repeatable Read | Stable snapshot from the first qualifying statement | PostgreSQL prevents phantoms here. Write skew remains possible. Conflicting updates may require retries |
| Serializable | Committed transactions behave like some serial execution | PostgreSQL may abort a transaction to rule out an invalid history. Retry the whole transaction on serialization failure |

PostgreSQL maps Read Uncommitted to Read Committed. Other databases can give the same names different behavior. A **phantom** appears when a repeated predicate sees a different set of rows because of another transaction.

**Write skew** can occur even with a stable snapshot. Teaching assistants A and B are both on duty. At least one must stay. Each transaction sees two people and marks its own person off duty. The writes touch different rows, so both can succeed. Under Read Committed, lock a shared shift row before counting in a subsequent statement. Another option is to run every relevant transaction at Serializable and handle retries.

#### Use an interleaving as evidence

Write $r_i(x)=v$ when transaction $i$ reads value $v$ from $x$, $w_i(x,v)$ for a write, $c_i$ for commit, and $a_i$ for abort. Start at $x=0$ and read each history left to right.

| History | Anomaly | Evidence |
|---|---|---|
| $w_1(x,9),r_2(x)=9,a_1$ | Dirty read | The reader saw a value from a transaction that later aborted. PostgreSQL prevents this even at its weakest level |
| $r_1(x)=0,w_2(x,9),c_2,r_1(x)=9,c_1$ | Non-repeatable read | One transaction saw two versions of one row |
| $r_1(x)=0,r_2(x)=0,w_1(x,1),c_1,w_2(x,1),c_2$ | Lost update | Two application-side increments raised the count by one. Where possible, increment the current database value in place |
| A counts 2 people on duty. B adds one and commits. A counts 3 | Phantom | The matching set changed even though the original rows stayed intact |

In the shift example, transaction $T_A$ saw B on duty before $T_B$ changed that row. A serial explanation must put $T_A$ first. B's read requires the opposite order. The cycle $T_A\to T_B\to T_A$ rules out every serial order that could explain both reads and the final empty shift.

**Two-session lab.** In the test database, run `CREATE TABLE duty (person text PRIMARY KEY, active boolean NOT NULL);` and `INSERT INTO duty VALUES ('A',true),('B',true);`. Commit setup before the experiment.

1. In both connections run `BEGIN ISOLATION LEVEL REPEATABLE READ;` and `SELECT count(*) FROM duty WHERE active;`. Wait until both see 2.
2. In A run `UPDATE duty SET active=false WHERE person='A';`. In B use `'B'` instead. Wait until both have attempted the update before committing.
3. Commit both. Count the people still on duty in a fresh transaction. Reset with `UPDATE duty SET active=true;`.
4. Repeat with `SERIALIZABLE`. Record errors at update or commit. On `40001`, roll back if necessary, start again from the read, and leave only if the fresh count exceeds one. The application must still check that condition.

In a PostgreSQL 16.2 test both sessions read 2 at each level. Repeatable Read let both commit, leaving 0 on duty. Serializable aborted one with `40001`, leaving 1. The victim and the point of failure may vary.

[Berenson et al., A Critique of ANSI SQL Isolation Levels](https://www.microsoft.com/en-us/research/publication/a-critique-of-ansi-sql-isolation-levels/) explains why checking only the three classic read anomalies can miss write skew. For PostgreSQL, see [Transaction Isolation](https://www.postgresql.org/docs/current/transaction-iso.html), [Explicit Locking](https://www.postgresql.org/docs/current/explicit-locking.html), and [MVCC](https://www.postgresql.org/docs/current/mvcc-intro.html).
