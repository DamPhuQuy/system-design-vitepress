
<a id="sec-19-3"></a>

### 19.3. Reproduce a race on demand

Use a test schema with `classes(id, capacity, remaining)` and `enrollments(class_id, student_id, status)`. Open two independent connections A and B at Read Committed isolation. Start with one free seat. Pause both transactions after an ordinary SELECT reads $R=1$ without locking the row for update. Let A write its precomputed value of zero, insert an enrollment, and commit. Then let B write zero, insert a different student, and commit. Both inserts can pass a unique constraint on class and student. This schedule exposes the flaw in reading a value, computing its replacement in the application, and writing it back unconditionally.

Repeat with a conditional update in the same transaction as the insert. Under PostgreSQL Read Committed, if B waits for A to update the same row and A commits, PostgreSQL rechecks B's UPDATE condition on the new row version. B must check the affected row count and skip the insert if it is zero. Roll back the entire transaction if the insert fails. At other isolation levels a serialization failure may require retrying the whole transaction. See [PostgreSQL transaction isolation](https://www.postgresql.org/docs/current/transaction-iso.html).

Put the synchronization barrier before the competing updates. If A already holds the row lock when it waits for B, the test itself can hang. Give the barrier a timeout and record the order of events. After both transactions finish, run this query against the test data.

```sql
SELECT c.id, c.capacity, c.remaining,
       COUNT(e.student_id) AS active_count,
       COUNT(DISTINCT e.student_id) AS distinct_students
FROM classes c
LEFT JOIN enrollments e
  ON e.class_id = c.id AND e.status = 'ACTIVE'
GROUP BY c.id, c.capacity, c.remaining
HAVING c.remaining NOT BETWEEN 0 AND c.capacity
    OR c.remaining + COUNT(e.student_id) <> c.capacity
    OR COUNT(e.student_id) <> COUNT(DISTINCT e.student_id);
```

Expect no rows, assuming valid foreign keys and non-null keys, capacity, and seat counts. This checks the final snapshot. To verify the replies, log each operation's business key, invocation and response times, status, enrollment ID, and attempt count. With no cancellations, match every confirmation to a record. Even a system that repairs itself after a second can return an incorrect read during that second.

**Check the history.** A receives confirmation at 10:00:01. B starts reading the same seat at 10:00:02 and sees it free. Nobody canceled. This violates a linearizable read contract. If the two operations overlapped and were the only operations, placing B before A could explain the read. With more operations, one ordering must explain the entire relevant history. Allow for timed-out writes that took effect. If clocks disagree across hosts, use timestamps from a common coordinator or establish causal order. [Jepsen describes the orders linearizability permits](https://jepsen.io/consistency/models/linearizable).
