
<a id="sec-9-1"></a>

### 9.1. Three ways to distribute data

| Operation | Where the data goes | Potential benefit | Remaining limit |
|---|---|---|---|
| Replication | Several locations hold the same data | Read capacity and recovery, depending on protocol | In a single-primary design, every write still reaches the primary |
| Table partitioning | A rule groups rows, possibly on one machine | Skip irrelevant partitions and manage retention | Partitions on one host share CPU, I/O, and a failure domain |
| Sharding | Independent owners hold horizontal slices | More storage and write capacity if work divides well | Harder routing, transactions, and recovery |

Suppose you retain download events for 90 days. Monthly partitions make old months easy to drop. For an exact daily cutoff, use smaller partitions or delete expired days individually in the month that straddles the cutoff. A half-open filter such as `occurred_at >= $start AND occurred_at < $end` avoids counting a boundary twice. Use `EXPLAIN` to verify that the planner or executor skips irrelevant partitions (partition pruning). If every query filters only by `student_id`, time partitioning may force each query to visit every partition.

In PostgreSQL, a UNIQUE or PRIMARY KEY constraint on a partitioned parent must include every partition key column, and the partition key must contain no expressions. With partitioning on `occurred_at`, uniqueness on `(event_id,occurred_at)` still allows the same `event_id` at different times. Check [Table Partitioning](https://www.postgresql.org/docs/current/ddl-partitioning.html) before promising table-wide ID uniqueness.

Vertical partitioning moves groups of columns into separate structures. For example, put large OCR text in a separate table from frequently read metadata. You can do this independently of splitting rows by school.
