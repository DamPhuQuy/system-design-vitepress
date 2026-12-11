
<a id="sec-7-5"></a>

### 7.5. Lab on retrying a seat reservation

For an anonymous unit, `UPDATE classes SET seats_left=seats_left-1 WHERE id=42 AND seats_left>0 RETURNING id` handles contention on one row. An empty result can also mean the class does not exist. TủĐề needs to know who owns the seat and what to do after a lost response.

A pessimistic lock on the class makes the state transition easy to verify. Assume enrollment is open, cancellation is unavailable, the authenticated session supplies the student's identity, and all writers follow the same protocol.

```sql
CREATE TABLE classes (
  id bigint PRIMARY KEY,
  capacity int NOT NULL CHECK (capacity >= 0),
  seats_left int NOT NULL CHECK (seats_left BETWEEN 0 AND capacity)
);
CREATE TABLE enrollments (
  class_id bigint REFERENCES classes(id),
  student_id bigint NOT NULL,
  PRIMARY KEY (class_id, student_id)
);
INSERT INTO classes VALUES (42,1,1);

CREATE FUNCTION enroll(p_class bigint, p_student bigint)
RETURNS text LANGUAGE plpgsql AS $fn$
DECLARE free_count int;
BEGIN
  SELECT seats_left INTO free_count FROM classes
  WHERE id = p_class FOR UPDATE;
  IF NOT FOUND THEN RETURN 'missing'; END IF;

  IF EXISTS (SELECT 1 FROM enrollments
             WHERE class_id=p_class AND student_id=p_student)
  THEN RETURN 'already_enrolled'; END IF;
  IF free_count = 0 THEN RETURN 'full'; END IF;

  INSERT INTO enrollments VALUES (p_class,p_student);
  UPDATE classes SET seats_left=seats_left-1 WHERE id=p_class;
  RETURN 'enrolled';
END;
$fn$;
```

Open two `psql` sessions on the same database. The function runs inside its caller's transaction.

1. In A run `BEGIN ISOLATION LEVEL READ COMMITTED; SELECT enroll(42,101);` and leave it open. A sees `enrolled`. The application must wait for commit before confirming externally.
2. In B run `BEGIN ISOLATION LEVEL READ COMMITTED; SELECT enroll(42,102);`. Watch B wait. A third session can inspect `pg_stat_activity` and `pg_blocking_pids(pid)`.
3. In A run `COMMIT;`. B should see `full`. Commit B with `COMMIT;`. Repeating `SELECT enroll(42,101);` returns `already_enrolled` even though the class is full. The API can treat either result indicating ownership as success.
4. Use a fresh class and roll back A instead. Predict who gets the seat. If B times out waiting for the lock, report a temporary failure. The timeout alone cannot justify `full`.

In a two-connection PostgreSQL 16.2 run, B's `pg_blocking_pids` included A's PID in both cases. B got `full` after A committed and `enrolled` after A rolled back. The reconciliation query below returned no rows. These results cover two schedules.

An induction argument covers all schedules under our assumptions. Initially $F=C$ and $E$ is empty. The class lock serializes the check and update. Rejection leaves the state unchanged. Success requires $F>0$ and a student outside $E$. It adds exactly one student and subtracts exactly one seat. A failure between statements rolls back the transaction's changes. Both invariants therefore survive each commit. An admin script that edits one table directly or two primaries accepting writes for class 42 would invalidate this proof.

Run this check periodically. Investigate any rows it returns.

```sql
SELECT c.id, c.capacity, c.seats_left, count(e.student_id) AS booked
FROM classes c LEFT JOIN enrollments e ON e.class_id=c.id
GROUP BY c.id
HAVING c.capacity <> c.seats_left + count(e.student_id);
```

For cancellation, lock the same class row and restore a seat only if exactly one enrollment was deleted. A delayed retry of an old enrollment could otherwise enroll the student again after cancellation. Give each operation an ID. Enforce uniqueness on caller and request key, record a payload fingerprint and outcome in the transaction, and reject key reuse with different input. Retain records through the retry window. After a network failure during commit, look up the outcome by key. Record an email task in the same transaction and send it later.

If each attempt on one class holds the lock for 5 ms on average, the serialized section tops out near $1/0.005=200$ attempts/s. Under this model 3,000 attempts take at least about 15 seconds. Measure lock hold time, wait time, and rejection rate separately. Keep HTTP calls and email outside the lock.

When touching multiple classes, lock in a consistent ID order to reduce deadlocks. For PostgreSQL errors `40001` and `40P01`, retry the entire transaction with a limit and randomized delay. Under light contention, you can check `WHERE version=$expected` and increment the version on success. Heavy contention makes retries expensive. A queue can smooth a burst. Fairness still depends on admission order, partitioning, retries, and priorities.
