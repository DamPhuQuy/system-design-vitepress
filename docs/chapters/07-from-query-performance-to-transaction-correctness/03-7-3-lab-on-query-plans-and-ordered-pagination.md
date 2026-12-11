
<a id="sec-7-3"></a>

### 7.3. Lab on query plans and ordered pagination

Use an empty PostgreSQL test database. The generated data has one popular course, many smaller ones, and deliberate timestamp ties.

```sql
CREATE TABLE documents (
  id bigint PRIMARY KEY,
  school_id int NOT NULL,
  course_code text NOT NULL,
  published_at timestamptz NOT NULL,
  is_public boolean NOT NULL,
  title text NOT NULL
);

INSERT INTO documents
SELECT i, 1 + i % 10,
       CASE WHEN i % 3 = 0 THEN 'DSP' ELSE 'M' || (i % 97) END,
       timestamptz '2026-01-01 00:00:00+00'
         + (i / 100) * interval '1 minute',
       i % 7 <> 0, 'De ' || i
FROM generate_series(1,300000) AS g(i);
ANALYZE documents;

EXPLAIN (ANALYZE, BUFFERS)
SELECT id, published_at, title
FROM documents
WHERE school_id = 1 AND course_code = 'DSP' AND is_public
ORDER BY published_at DESC, id DESC
LIMIT 30;

CREATE INDEX documents_public_feed
ON documents (school_id, course_code, published_at DESC, id DESC)
WHERE is_public;
ANALYZE documents;
-- Run the same EXPLAIN statement again.
```

In one PostgreSQL 16.2 run on these 300,000 rows, the node below Limit changed from Gather Merge to an Index Scan on `documents_public_feed`. For the same 30 results, the root reported 2,564 buffer hits before indexing and 10 hits plus 3 reads afterward. These counts measure buffer accesses in one run. They cannot tell you the number of distinct pages or predict a speedup. If your machine picks another plan, explain why.

Equality filters fix the first two index columns. Within that key range the entries already have the requested order. The partial index excludes private documents, so an admin query that includes them needs a different plan. Change `DSP` to `M1`, drop the school filter, then drop `LIMIT`. Before each change, predict whether the database can stop early.

Read the plan upward from the nodes that supply rows.

1. Compare estimated `rows` with `actual rows` when a node ran to completion. A parent `LIMIT` can stop it after 30 rows even if thousands really match. Large unexplained gaps suggest stale statistics, skew, or correlated columns. Try `ANALYZE` or multicolumn statistics before forcing a plan.
2. For repeated nodes, `actual rows` and times usually report per-loop averages. Multiply by `loops` to estimate work. Parent times include child work, so adding the whole tree double-counts. The planner uses its own units for `cost`.
3. Inspect `Rows Removed by Filter`, sorts, temporary disk use, and `Buffers`. A `shared hit` found data in PostgreSQL buffers. The operating system may still serve a `shared read` from memory.
4. Repeat runs, record cache state, and compare insert costs too. `EXPLAIN ANALYZE` executes the statement and adds measurement overhead. Test writes in isolation. Rollback may leave effects such as consumed sequence values or external calls.

Keyset pagination starts the next page after the last key pair on the previous page. Here the course is fixed. Bound parameters `$1` through `$3` are the school, last timestamp, and last ID. In `psql`, prefix the SELECT with `PREPARE page AS` and try `EXECUTE page(1,'2026-01-03 00:00:00+00',300000);`. To fetch the actual next page, substitute the last two values from row 30.

```sql
SELECT id, published_at, title
FROM documents
WHERE school_id = $1 AND course_code = 'DSP' AND is_public
  AND (published_at,id) < ($2,$3)
ORDER BY published_at DESC, id DESC
LIMIT 30;
```

`id` breaks timestamp ties. `OFFSET 300000` may force a scan past 300,000 rows. A cursor with a suitable index avoids that cost, though jumping straight to page 10,000 becomes harder. If sort keys change between requests, rows may still repeat or disappear. For a fixed report, use an appropriate snapshot or materialize a result set. Bind the cursor to its filters and recheck permissions on each request.

See [Using EXPLAIN](https://www.postgresql.org/docs/current/using-explain.html), [Partial Indexes](https://www.postgresql.org/docs/current/indexes-partial.html), and [Full Text Search](https://www.postgresql.org/docs/current/textsearch.html).
