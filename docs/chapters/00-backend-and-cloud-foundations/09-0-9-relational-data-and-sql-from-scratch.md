
<a id="sec-0-9"></a>

### 0.9. Relational data and SQL from scratch

[Part 0](#sd-0) · [Contents](#contents)

TủĐề wants a report showing each course, how many students submitted work, and their average score. One student submits twice. Another submits once and earns zero. A third awaits grading. Should any of them count twice? Does a pending grade lower the average? Should a course with no submissions disappear?

Write the meaning of one result row before writing SQL. Here is one possible contract.

- Return one row per course, including empty courses.
- Count each submitting student once, regardless of attempts or grades.
- Average each student's latest graded attempt, giving each graded student equal weight. Include zero. Leave the average unknown if nobody has a grade.

We will build this report in stages. A plausible query can run quickly and still get all three rules wrong.

#### Relations, keys, and the meaning of a row

A relation describes facts with named attributes. A tuple supplies one value per attribute. In SQL, a table represents these as columns and rows. Its schema specifies names, types, and rules. Its current contents are one state allowed by those rules. A PostgreSQL *schema* can also mean a namespace within a database, as in `public.course`.

Start by finishing the sentence “One row records …” for every table. Database designers call this the **grain**. In our example one learner row represents one person, one course row represents one course, and one attempt row represents one submission. Storing a score on the learner would give that person room for only one score across all courses.

A key identifies a row. A primary key is unique and required. A foreign key references a key in another table, or sometimes in the same table. It prevents dangling references. A learner can make many attempts. Each attempt belongs to exactly one learner and one course. As a result, learners and courses have a many-to-many relationship through attempts. If students may enroll without submitting, give enrollment a separate table. The absence of a submission tells you nothing definite about enrollment.

A generated numeric ID is convenient for references. It cannot tell whether two rows describe the same real event. If attempt numbers start at one for each learner in each course, enforce uniqueness of the whole combination too. Chapter 7 develops this reasoning into functional dependencies and normalization.

#### Set up a small database you can check by hand

Use a disposable PostgreSQL server, the command-line client `psql`, and a role allowed to create a database. The examples use PostgreSQL 16 syntax. Shell commands assume the PostgreSQL client tools already point to your test server through their connection defaults. If someone supplies an empty lab database, substitute its name and skip `createdb`. For a rerun choose a fresh database name. Keep this lab separate from the tables in Chapter 7.

```sh
createdb td_basics
psql -X -v ON_ERROR_STOP=1 -d td_basics
```

Run the SQL blocks in order in that session unless instructed otherwise. `-X` skips local startup customization. `ON_ERROR_STOP` makes a script stop on an unexpected error. In interactive `psql`, terminate SQL with a semicolon. Use `\dt` to list tables, `\d attempt` to inspect a table, and `\q` to exit. Backslash commands belong to the client.

```sql
BEGIN;
CREATE TABLE learner (
    learner_id integer PRIMARY KEY,
    display_name text NOT NULL
);
CREATE TABLE course (
    course_id integer PRIMARY KEY,
    code text NOT NULL UNIQUE
);
CREATE TABLE attempt (
    attempt_id integer PRIMARY KEY,
    learner_id integer NOT NULL REFERENCES learner(learner_id),
    course_id integer NOT NULL REFERENCES course(course_id),
    attempt_no integer NOT NULL CHECK (attempt_no >= 1),
    submitted_at timestamptz NOT NULL,
    score integer CHECK (score BETWEEN 0 AND 100),
    UNIQUE (learner_id, course_id, attempt_no)
);

INSERT INTO learner VALUES (1,'An'), (2,'Binh'), (3,'Chi'), (4,'An');
INSERT INTO course VALUES (10,'DSP'), (20,'DB'), (30,'NET');
INSERT INTO attempt
  (attempt_id,learner_id,course_id,attempt_no,submitted_at,score)
VALUES
  (101,1,10,1,'2026-01-01 10:00+00',60),
  (102,1,10,2,'2026-01-02 10:00+00',90),
  (103,2,10,1,'2026-01-02 10:00+00',0),
  (104,3,10,1,'2026-01-03 10:00+00',NULL),
  (105,1,20,1,'2026-01-03 10:00+00',80),
  (106,1,20,2,'2026-01-04 10:00+00',NULL),
  (107,3,20,1,'2026-01-04 10:00+00',80);
COMMIT;

SELECT count(*) AS attempts, count(score) AS graded FROM attempt;
```

Read the last statement as “return two counts from the attempt table.” The first counts rows. The second counts rows with a known score. `AS` names the output columns. Expect 7 attempts and 5 grades. By default `psql` displays NULL as an empty field. Run `\pset null NULL` if you want it shown explicitly. Learners 1 and 4 share a name. Any report grouping people by name will conflate them. This small exercise treats course codes as globally unique. Chapter 7 changes the requirement to uniqueness within each school and adjusts the key accordingly.

`integer` fits whole scores. For exact fractional amounts choose a defined integer unit or an appropriate `numeric` precision and scale. Floating-point approximations can be fine for measurements. Specify rounding rules before using them for grades or money. `timestamptz` represents an instant. PostgreSQL displays it in the session time zone. Preserve the original zone separately if it matters, for example when scheduling a recurring local class across daylight saving changes. See [PostgreSQL date and time types](https://www.postgresql.org/docs/current/datatype-datetime.html).

A `CHECK` rejects false. It permits unknown, so the range check deliberately accepts a missing score. Use `NOT NULL` as well when a value is mandatory. PostgreSQL normally allows multiple nulls in a unique column. The required columns in the composite unique key avoid that ambiguity. Deleting learner 1 while attempts still reference that learner fails under the default foreign key action. Use cascading deletion only when the dependent records should share the parent's lifetime. Historical grades often need a separate retention policy. See [PostgreSQL constraints](https://www.postgresql.org/docs/current/ddl-constraints.html).

#### Think in operations on tables

Relational algebra describes how to derive a relation from others. SQL combines similar operations in a declarative statement. You specify which result is correct. The database chooses a physical plan to obtain it. Classical relations are sets. SQL queries usually retain duplicate rows and promise no output order without `ORDER BY`. These differences matter when counting or paging.

| Algebraic idea | SQL expression | Question |
|---|---|---|
| Selection $\sigma$ | `WHERE score >= 80` | Which rows qualify? |
| Projection $\pi$ | `SELECT learner_id`, with `DISTINCT` for set semantics | Which attributes survive? |
| Cartesian product | `CROSS JOIN` | What are all possible pairs? |
| Join | `JOIN ... ON ...` | Which pairs satisfy a relationship? |
| Union | `UNION` removes duplicates, `UNION ALL` preserves multiplicity | Which rows occur in either input? |
| Intersection and difference | `INTERSECT` and `EXCEPT` | Which rows occur in both inputs, or only in the first? |
| Grouping and aggregation | `GROUP BY` with `count`, `sum`, or `avg` | What is true of each group? |

For example, $\pi_{learner\_id}(\sigma_{score\ge80}(attempt))$ gives the set of learners with at least one score of 80 or higher. Predict the output with and without duplicate elimination.

```sql
SELECT DISTINCT learner_id FROM attempt WHERE score >= 80 ORDER BY learner_id;

SELECT learner_id FROM learner
EXCEPT
SELECT learner_id FROM attempt
ORDER BY learner_id;
```

The first query returns 1 and 3. Without `DISTINCT` it returns 1, 1, 3. The second returns 4, the only learner without attempts. Set operations pair columns by position, so use the same meaning and compatible types on both sides. See [Silberschatz, Korth, and Sudarshan, Introduction to the Relational Model](https://www.db-book.com/slides-dir/PDF-dir/ch2.pdf) and [PostgreSQL SELECT](https://www.postgresql.org/docs/current/sql-select.html).

#### NULL and three-valued logic

In this schema `NULL` means “awaiting grading.” A comparison with an unknown score normally yields unknown, even `score = NULL`. A `WHERE` clause retains only true. Thus `score <> 0` drops the zero and both ungraded attempts. The expression `NOT (score = 0)` does the same because negating unknown still gives unknown.

```sql
SELECT attempt_id FROM attempt WHERE score IS NULL ORDER BY attempt_id;
SELECT attempt_id FROM attempt WHERE score IS DISTINCT FROM 0 ORDER BY attempt_id;
```

The first returns 104 and 106. The second returns every ID except 103. `IS DISTINCT FROM` treats a null and a non-null value as different and two nulls as equal for this comparison. Another trap is `x NOT IN (1, NULL)`. For `x=2` one comparison is unknown, so the predicate cannot establish that 2 is absent. For an absence test against a table, consider a correlated `NOT EXISTS` with an explicit matching rule.

`COALESCE(score,0)` substitutes zero. Do that only if policy counts missing work as zero. `avg(score)` averages known scores. `avg(COALESCE(score,0))` changes the denominator. Where distinct missing states matter, store a status such as pending, excused, or withdrawn. See [comparison predicates](https://www.postgresql.org/docs/current/functions-comparison.html).

#### Joins change how many times a fact appears

An inner join returns matching pairs. A left join also preserves unmatched rows on the left, filling columns from the right with nulls. For an equality join on a required key $k$, let $L_k$ and $R_k$ count matching key occurrences in each input. With no other predicate,

$$
N_{\mathrm{inner}}=\sum_k L_k R_k,\qquad
N_{\mathrm{left}}=\sum_k L_k\max(1,R_k).
$$

Each matching left row pairs with every matching right row. If a course has 4 attempts and 3 tags, joining both collections through that course creates 12 rows. Summing a fee per attempt would triple it. Aggregate each collection to the desired grain before joining. `SUM(DISTINCT fee)` can silently collapse two valid fees of equal value.

```sql
SELECT c.code, count(*) AS joined_rows,
       count(a.attempt_id) AS attempts,
       count(DISTINCT a.learner_id) AS submitters,
       round(avg(a.score),2) AS mean_per_graded_attempt
FROM course AS c
LEFT JOIN attempt AS a ON a.course_id = c.course_id
GROUP BY c.course_id, c.code
ORDER BY c.course_id;
```

| Course | Joined rows | Attempts | Submitters | Mean per graded attempt |
|---|---:|---:|---:|---:|
| DSP | 4 | 4 | 3 | 50.00 |
| DB | 3 | 3 | 2 | 80.00 |
| NET | 1 | 0 | 0 | NULL |

NET contributes one placeholder row. `count(*)` includes it and `count(a.attempt_id)` ignores its missing ID. A filter `WHERE a.score >= 80` after this join removes NET entirely. Putting the condition in `ON` keeps all courses and attaches only qualifying attempts. That also changes which learners count as submitters. Decide separately what belongs in each metric.

A useful logical reading order is `FROM` and joins, `WHERE` on individual rows, `GROUP BY`, `HAVING` on groups, window calculations, output expressions and duplicate handling, then ordering and limits. For example, add `HAVING count(a.attempt_id) >= 4` before `ORDER BY` to retain only DSP. The optimizer can rearrange physical operations that preserve the result. See [table expressions](https://www.postgresql.org/docs/current/queries-table-expressions.html) and [aggregate functions](https://www.postgresql.org/docs/current/tutorial-agg.html).

#### Use a window when you still need individual rows

DSP's mean of 50 gives learner 1 two votes. We want the latest graded attempt per person. A window function computes over related rows while retaining each input row. `PARTITION BY` sets the group for the calculation. `ORDER BY` inside the window controls its sequence. It does not sort the final report.

```sql
WITH submitters AS (
    SELECT course_id, count(DISTINCT learner_id) AS n
    FROM attempt
    GROUP BY course_id
), ranked AS (
    SELECT course_id, learner_id, score,
           row_number() OVER (
             PARTITION BY course_id, learner_id
             ORDER BY submitted_at DESC, attempt_id DESC
           ) AS pos
    FROM attempt
    WHERE score IS NOT NULL
), grades AS (
    SELECT course_id, count(*) AS graded_students,
           round(avg(score),2) AS mean_score
    FROM ranked
    WHERE pos = 1
    GROUP BY course_id
)
SELECT c.code, coalesce(s.n,0) AS submitters,
       coalesce(g.graded_students,0) AS graded_students, g.mean_score
FROM course c
LEFT JOIN submitters s ON s.course_id = c.course_id
LEFT JOIN grades g ON g.course_id = c.course_id
ORDER BY c.course_id;
```

Each name in `WITH` identifies an intermediate query, called a common table expression (CTE). You can inspect one by replacing the final SELECT with a read from that name. The name alone promises no particular materialization strategy. Both inputs to the final joins have at most one row per course.

| Course | Submitters | Graded students | Mean score |
|---|---:|---:|---:|
| DSP | 3 | 2 | 45.00 |
| DB | 2 | 2 | 80.00 |
| NET | 0 | 0 | NULL |

For DSP, $(90+0)/2=45$. For DB, filtering out ungraded work before ranking keeps learner 1's earlier 80. If the rule changes to “consider the last submission only, then include it if graded,” rank every attempt and move the non-null filter next to `pos = 1`. DB then has one graded student, yet its mean remains 80. A test that checks only the mean misses the policy change.

The ID breaks timestamp ties deterministically. If business order follows attempt number, order by that instead. For a leaderboard that gives equal scores the same place, use `rank()` for gaps after ties or `dense_rank()` for consecutive ranks. For a running sum, specify the frame, for example `ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW` with a deterministic order. An ordered window's default frame may include later peers tied on the sort key. See [PostgreSQL window functions](https://www.postgresql.org/docs/current/tutorial-window.html).

#### Exercise on absence

Return the IDs of learners who have never received a grade, including people with no submissions. Then predict the result if you join to attempts and keep rows where the score is null.

**Answer.** Only learner 4 has no graded attempt. Use the absence of any matching graded row.

```sql
SELECT l.learner_id
FROM learner l
WHERE NOT EXISTS (
    SELECT 1 FROM attempt a
    WHERE a.learner_id = l.learner_id AND a.score IS NOT NULL
)
ORDER BY l.learner_id;
```

A left join followed by `WHERE a.score IS NULL` also admits learners 1 and 3. Each has pending work alongside a grade. “Has at least one missing grade” and “has no grades” are different predicates.
