
<a id="sec-11-1"></a>

### 11.1. Start with a jobs table

If you already run PostgreSQL, a table can hold the work. Define which requests represent the same intent. For example, combine owner, object, input version, operation and encoding settings. Give a deliberate new run its own identity. Return 202 after commit with a job ID and an access-controlled status URL. On a retry with the same key and payload, return the existing job. Reject key reuse with a different payload. A unique constraint prevents duplicates when two requests both find no existing job.

**Two-session PostgreSQL lab.** Use an empty test database. The minimal table covers claiming work and publishing results. A real application also needs ownership, request keys, error history and read permissions. Use short transactions at Read Committed. Run the setup once.

```sql
CREATE TABLE jobs (
    id bigint PRIMARY KEY,
    input_version text NOT NULL,
    state text NOT NULL CHECK (state IN ('queued','running','ready','failed')),
    attempts integer NOT NULL DEFAULT 0,
    generation bigint NOT NULL DEFAULT 0,
    next_run_at timestamptz NOT NULL DEFAULT now(),
    lease_until timestamptz,
    result_key text,
    CHECK ((state = 'running') = (lease_until IS NOT NULL)),
    CHECK ((state = 'ready') = (result_key IS NOT NULL))
);
INSERT INTO jobs (id, input_version, state) VALUES (42, 'v7', 'queued');
```

A worker claims a job in one short transaction. Both `generation` and `attempts` start at zero. The second branch makes expired jobs eligible again after a worker dies.

```sql
WITH candidate AS (
  SELECT id
  FROM jobs
  WHERE (state = 'queued' AND next_run_at <= now())
     OR (state = 'running' AND lease_until <= now())
  ORDER BY next_run_at, id
  FOR UPDATE SKIP LOCKED
  LIMIT 1
)
UPDATE jobs j
SET state = 'running',
    lease_until = now() + interval '90 seconds',
    generation = j.generation + 1,
    attempts = j.attempts + 1
FROM candidate c
WHERE j.id = c.id
RETURNING j.id, j.input_version, j.generation;
```

Commit immediately, then process the file. [PostgreSQL's SKIP LOCKED](https://www.postgresql.org/docs/current/sql-select.html#SQL-FOR-UPDATE-SHARE) lets competing workers skip locked rows. The result can omit work, so use another query for a consistent view of the whole queue. Track the oldest job to detect starvation. As the table grows, inspect plans for both branches. Separate indexes or a separate reclaim step may help. Retire history according to your retention policy.

A *lease* grants temporary processing rights. A five-minute job must renew before the 90-second deadline. Condition renewal on ID, state, generation and a still-valid lease. Compare times on the database clock. In [PostgreSQL](https://www.postgresql.org/docs/current/functions-datetime.html#FUNCTIONS-DATETIME-CURRENT), `now()` stays fixed at transaction start. Keep transactions short. If you must check expiry after waiting on a row lock, acquire the lock first and then compare against `clock_timestamp()` in that transaction.

Stop publishing if renewal fails. A suspended worker may wake up after another worker has taken over. Write each attempt's output under its own generation-specific path and publish the pointer conditionally. Prepare this statement in each session. Its parameters are ID, generation and output key.

```sql
PREPARE publish_job(bigint, bigint, text) AS
UPDATE jobs
SET state = 'ready', result_key = $3, lease_until = NULL
WHERE id = $1 AND state = 'running'
  AND generation = $2 AND lease_until > clock_timestamp()
RETURNING id, generation, result_key;
```

If the update returns no rows, reread the job. A previous attempt may have committed and lost its response. Before deleting an orphan file, allow a grace period and check for references. The generation acts as a *fencing token* where the database checks it. If both workers overwrite the same file before issuing the SQL, this check comes too late to protect the file.

On a transient error, move the job back to `queued`, clear the lease and schedule the next attempt. Check current ownership for this transition, renewals and failure reports alike. Route permanent errors and exhausted retries to review. Add a reclaim limit to this simplified example so that a worker that repeatedly dies before reporting failure cannot loop forever.

Run the following schedule with the default psql autocommit behavior outside explicit transactions. The manual expiry in step 2 simulates elapsed time in the test database.

1. In A, run `BEGIN` and the `WITH candidate ...` statement. Leave the transaction open. Run the same claim in B. B immediately gets zero rows because A holds the lock. Run `COMMIT` in A. A owns generation 1.
2. In B, simulate a stalled A with `UPDATE jobs SET lease_until = clock_timestamp() - interval '1 second' WHERE id = 42`. Claim again in B to receive generation 2. Complete the next two steps within 90 seconds of this claim.
3. In A, run `EXECUTE publish_job(42, 1, 'v7/run1')`. It updates no rows even though the job's **new** lease is valid. Removing the generation check would let A pass the time check using B's lease.
4. In B, run `EXECUTE publish_job(42, 2, 'v7/run2')`. The result should point to `v7/run2`. Repeating the command updates zero rows. Read the table to distinguish a previous success from loss of ownership.

On PostgreSQL 16.2, the two-connection test left the job `ready` with two attempts, generation 2 and result key `v7/run2`. This tests one interleaving. Database loss, primary failover and file write failures need separate tests.

In [Burrows's Chubby paper, OSDI 2006](https://research.google/pubs/the-chubby-lock-service-for-loosely-coupled-distributed-systems/), the recipient can inspect a lock generation in a *sequencer*. The same idea applies here. The component that performs the effect needs a way to reject a former owner. If restoring a backup rolls a counter back while old workers still run, isolate those workers or change the identifier namespace before enabling writes. Generation 2 has meaning only within the same job and recovery history.

An in-process `BlockingQueue` can coordinate local work. If restart erases it, keep a durable source and scan for unfinished jobs. Consider a separate broker when polling imposes significant load, routing becomes complex or multiple groups need independent consumption.
