
<a id="sec-0-10"></a>

### 0.10. How databases execute, isolate and persist work

[Part 0](#sd-0) · [Contents](#contents)

Follow one request to grade attempt 104. A handler receives the attempt ID and score. It checks permissions, borrows a database connection, submits a command, waits for the result and commit, then releases the connection. The database must locate the row, decide whether this writer may update it, preserve constraints, and make the change recoverable. Each stage can add delay or fail.

#### From an application call to SQL

A database driver speaks the server's wire protocol, converts values between types, and exposes results and errors. A connection carries session state, including its current transaction. A pool reuses connections. Waiting for a free connection takes time before the server sees a query. Measure pool wait separately from database execution and result transfer.

Bind input values as parameters. This keeps input data separate from SQL syntax and preserves type information. PostgreSQL's server-side example below uses `$1`. JDBC usually uses `?` in a `PreparedStatement`. Bind values cannot stand for arbitrary identifiers or keywords. If users choose sort order, map their choices to a small set of known clauses. Apply authorization checks independently.

```sql
PREPARE history(integer) AS
SELECT attempt_id, score
FROM attempt
WHERE learner_id = $1
ORDER BY submitted_at DESC, attempt_id DESC;
EXECUTE history(1);
DEALLOCATE history;
```

Expect attempts 106, 105, 102, 101 in order, with scores NULL, 80, 90, 60. Preparing a statement does not cache its result. PostgreSQL can choose a generic or parameter-specific plan. Check plans for both frequent and rare keys. See [PREPARE](https://www.postgresql.org/docs/current/sql-prepare.html) and [JDBC prepared statements](https://docs.oracle.com/javase/tutorial/jdbc/basics/prepared.html).

An object-relational mapper (ORM) maps rows to objects. It may track changed objects and issue writes at a later flush. Flushing can send SQL while the transaction remains open. A generated ID or a successful flush alone is insufficient evidence of commit.

Suppose a handler fetches 50 courses, then accesses each course's lazily loaded attempts. With no batching or cache reuse, it sends $1+50=51$ statements. This is the N+1 problem. At a hypothetical 2 ms per sequential round trip, network waits alone total about 102 ms. Count statements per request in a trace. Try a projection with the fields you need, a batch fetch by course IDs, or a grouped query. Joining multiple collections can multiply rows as in section 0.9. Compare transferred bytes, round trips, and memory as well as query count. See the fetching discussion in the [Hibernate ORM User Guide](https://docs.hibernate.org/orm/7.1/userguide/html_single/Hibernate_User_Guide.html).

Keep all statements that must commit together on the same transaction and connection. Verify the framework's transaction boundary and autocommit behavior. On failure, roll back before returning the connection and ensure the pool resets session state. Avoid holding a connection while waiting for user input or an unrelated HTTP call. See [JDBC transactions](https://docs.oracle.com/javase/tutorial/jdbc/basics/transactions.html).

#### How the engine chooses a plan

The parser checks syntax. Analysis resolves names and types. Rewriting can expand a view. The planner estimates row counts and compares ways to access, join, sort, and aggregate rows. The executor runs the chosen operators. A normal view stores a query definition. A materialized view stores results and needs a refresh policy.

A sequential scan examines table pages. An index maps search keys to locations or stored values. PostgreSQL builds indexes for primary and unique keys, including the composite uniqueness constraint in our lab. It does not automatically create a separate lookup index on every referencing foreign key column. Check both the existing indexes and the direction in which you traverse a relationship.

| Join strategy | Mechanism | Look for |
|---|---|---|
| Nested loop | Take an outer row, then find matching inner rows | Efficient for few outer rows and cheap indexed lookups. Repeated full inner scans are costly |
| Hash join | Build a hash table on one input and probe it with the other | Useful for equality joins. Underestimated size can force batches and temporary I/O |
| Merge join | Advance through inputs ordered on compatible keys | Existing order can help. Check sorting cost and repeated matches on duplicate keys |

Run a plan for one course.

```sql
ANALYZE attempt;
EXPLAIN (ANALYZE, BUFFERS)
SELECT attempt_id, score FROM attempt
WHERE course_id = 10 ORDER BY submitted_at DESC, attempt_id DESC;
```

The query produces four rows. On this tiny table, reading it all and sorting can be cheap. A sequential scan alone is no reason to add an index. Compare estimated and actual row counts, rows filtered, and pages touched. `EXPLAIN ANALYZE` executes the statement. Use an isolated database when experimenting with writes. The 300,000-row lab in Chapter 7 shows how size and order affect this decision. See the [PostgreSQL planner](https://www.postgresql.org/docs/current/planner-optimizer.html) and [EXPLAIN](https://www.postgresql.org/docs/current/sql-explain.html).

#### What one update changes in memory and on disk

PostgreSQL normally stores a heap table as fixed-size pages, commonly 8 KiB. Each page includes bookkeeping, pointers to row versions, and the versions themselves. Headers, alignment, free space, indexes, and old versions make a row count times payload width a poor physical size estimate. Large values may use separate storage. Measure the current layout in bytes.

```sql
SHOW block_size;
SELECT pg_relation_size('attempt') AS main_bytes,
       pg_indexes_size('attempt') AS index_bytes,
       pg_total_relation_size('attempt') AS total_bytes;
```

In a PostgreSQL 16.2 run, the block size was 8,192 bytes. The seven attempts used one main page and 32,768 bytes of indexes, for 40,960 bytes total. The total can include auxiliary storage beyond the first two columns. Seven rows occupy a small fraction of allocated space. Populate representative data and repeat after realistic updates and deletes before extrapolating.

A reader first looks for a page in shared buffers. A miss may still hit the operating system's page cache. A writer changes a buffered page and marks it dirty, meaning the in-memory contents need writing back. PostgreSQL normally creates a new row version on update. Older versions let ongoing readers finish with a consistent view. Once nobody needs them, vacuum can reclaim space for reuse. Ordinary vacuum typically leaves the file allocated. Long transactions can delay reclamation. Check transaction age and vacuum progress before attributing growth to new business data. See [page layout](https://www.postgresql.org/docs/current/storage-page-layout.html) and [routine vacuuming](https://www.postgresql.org/docs/current/routine-vacuuming.html).

#### Changes, transactions, and concurrent writers

`INSERT` adds rows, `UPDATE` changes matching rows, and `DELETE` removes matching rows. Omitting the filter on an update or delete targets the entire table. PostgreSQL's `RETURNING` exposes affected rows directly. A statement can succeed while changing zero rows. Make that outcome part of the API contract.

A transaction groups statements into one commit or rollback. In ordinary autocommit mode a successful standalone statement commits independently. Use an explicit transaction when several changes must stand together. A savepoint lets you undo part of an open transaction. Other sessions still wait for the outer commit to see its effects.

```sql
BEGIN;
UPDATE attempt SET score = 75
WHERE attempt_id = 104 AND score IS NULL
RETURNING attempt_id, score;
SAVEPOINT before_edit;
DELETE FROM attempt WHERE attempt_id = 104 RETURNING attempt_id;
ROLLBACK TO SAVEPOINT before_edit;
SELECT score FROM attempt WHERE attempt_id = 104;
ROLLBACK;
SELECT score IS NULL AS original_restored
FROM attempt WHERE attempt_id = 104;
```

Expect the update to return 104 and 75, the delete to return 104, the first read to show 75, and the final check to return true. Your transaction can see its own writes. The outer rollback restores the starting state.

**Two-session exercise.** Open another `psql` connection to the same database. Use PostgreSQL Read Committed in both sessions. Assume no other writers and no lock timeout during the exercise.

1. In A run `BEGIN ISOLATION LEVEL READ COMMITTED;` followed by `UPDATE attempt SET score=75 WHERE attempt_id=104 AND score IS NULL;`. Leave A open.
2. In B run `BEGIN ISOLATION LEVEL READ COMMITTED;` and `SELECT score FROM attempt WHERE attempt_id=104;`. The ordinary read sees the earlier committed NULL. Now run `UPDATE attempt SET score=85 WHERE attempt_id=104 AND score IS NULL RETURNING score;`. It waits.
3. Commit A. B rechecks the condition on the updated row. The command affects zero rows because the score is now 75. Commit B. A fresh read returns 75.
4. Reset the disposable fixture in autocommit with `UPDATE attempt SET score=NULL WHERE attempt_id=104;`. Repeat, this time rolling back A. B now returns 85. Roll back B to leave the fixture unchanged.

The predicate encodes “grade only once.” A policy permitting corrections needs another rule, such as checking the version the grader originally read and recording the old value. Without the predicate, B could overwrite A after waiting. If the connection fails while awaiting commit, the caller may not know which outcome occurred. Reconcile by operation ID before retrying a nonrepeatable side effect.

Read Committed gives each ordinary read a fresh snapshot. Repeatable Read lets a transaction keep a stable snapshot across reads. Some rules involve multiple rows, such as always keeping one assistant on duty. Two writers can observe a valid snapshot and change different rows in a way that breaks such a rule. Chapter 7 demonstrates this failure and compares explicit locking with Serializable. See [transactions](https://www.postgresql.org/docs/current/tutorial-transactions.html) and [PostgreSQL isolation levels](https://www.postgresql.org/docs/current/transaction-iso.html).

#### Why a committed row survives a crash

A database that had to force every touched table and index page to storage at each commit would often wait on many scattered writes. PostgreSQL records changes in an append-oriented write-ahead log (WAL). Before a changed data page reaches durable storage, its required WAL must be durable. Under ordinary durable settings, a successful local commit waits for the necessary log through the commit record. Several transactions may share a flush. Dirty table pages can reach storage later.

A checkpoint establishes a recovery starting point and coordinates page writes. After a crash, recovery replays the required log and restores a consistent state in which uncommitted changes remain invisible. If the host loses every local disk, a locally durable log vanishes too. Ask which failures an acknowledgment covers, including the storage system's flush behavior. Chapter 8 follows the same log to another machine. See [PostgreSQL WAL](https://www.postgresql.org/docs/current/wal-intro.html).

#### Restore a backup and test a business fact

Crash recovery helps after an abrupt stop. A correctly committed accidental deletion is valid history, and replicas can replay it too. Keep recoverable history outside the failure domain of the live data. A logical dump describes objects and data for reconstruction. A physical base backup plus a continuous, complete archive of required WAL can support point-in-time recovery, including stopping just before an unwanted transaction. The restore also needs compatible software, configuration, credentials, and any external objects referenced by the database.

Exit `psql`. With the fixture reset, run these shell commands in a fresh private directory on the lab machine. Choose an unused destination database and a new archive path. Restore only trusted dumps because restoration can execute SQL supplied by the archive.

```sh
pg_dump -Fc -f td_basics.dump td_basics
createdb td_recovered
pg_restore --exit-on-error --no-owner --no-privileges \
  -d td_recovered td_basics.dump
psql -X -v ON_ERROR_STOP=1 -d td_recovered \
  -c 'SELECT count(*) AS attempts, count(score) AS graded FROM attempt'
```

Expect 7 and 5. Connect to `td_recovered` and rerun the full report. Confirm DSP still averages 45, DB has two graded students, and NET remains visible. In the PostgreSQL 16.2 lab, all ten SQL blocks ran, both concurrent update outcomes matched the predictions, and the restored report matched all three rows. This checked a logical restore on one host. Row counts alone could miss swapped grades. This lab deliberately skips ownership and grants. A production drill must also verify application access, cluster-wide roles, and references to external files. Record elapsed time and the newest recoverable business event. Compare them with the recovery targets in Chapter 13.

Read [pg_dump](https://www.postgresql.org/docs/current/app-pgdump.html), [pg_restore](https://www.postgresql.org/docs/current/app-pgrestore.html), and [continuous archiving](https://www.postgresql.org/docs/current/continuous-archiving.html).

#### Choose a data model by the operation it must support

For each candidate, write one important read, one update that must stay correct under concurrency, and one recovery procedure. Identify the authoritative copy. A second store creates synchronization work even if its queries are faster.

| Model | Natural operation | Boundary to test |
|---|---|---|
| Relational | Join courses and learners, enforce unique attempts, commit related changes | Can suitable indexes and a local transaction meet the measured target? |
| Document | Fetch a self-contained paper with variable nested metadata | Do shared facts change independently? How large can an embedded collection grow? |
| Key–value | Fetch an expiring result by exact key | How would you list by another attribute or recover after eviction? |
| Graph | Traverse variable-length prerequisite or social relationships | Do measured traversals justify a separate engine over indexed edges and recursive SQL? |
| Search index | Rank documents by terms and language-specific relevance | How quickly do edits and permission revocations reach results? |
| Column-oriented analytics | Aggregate a few fields across long event histories | What ingestion delay is acceptable and who reconciles totals? |
| Object storage | Stream a large PDF by versioned key | How will metadata, authorization, cleanup, and recovery stay consistent with the bytes? |

These are data and access patterns. One engine can support several. For TủĐề, keep grade facts together in SQL, place large files in object storage, and test search and reporting on representative data before adding more systems.

**Transfer exercise.** A team proposes copying every student's latest score into a key–value store to speed up the report. What happens if a teacher retracts the most recent grade?

**Answer.** The correct value may revert to an earlier graded attempt or become unknown. A cache holding only the latest score cannot reconstruct that history. Keep the attempts, define the ordering rule, and recompute or invalidate the affected entry after a committed change. Measure the report first. If a grouped query already meets the target, you can avoid that synchronization path.
