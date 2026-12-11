
<a id="sec-7-1"></a>

### 7.1. Describe access patterns before drawing tables

Test the limits of a plan explanation in [the PostgreSQL read investigation](#sec-23-7). Separate page visits, kernel caching and device operations.

For each operation, record who makes the request, the lookup key, filters, sort order, result size, frequency, and acceptable staleness. Assume each document belongs to one main course and course codes are unique within a school.

| Operation | Scope and order | Correctness requirement | First design |
|---|---|---|---|
| List public exam papers | Latest 30 for one school and course | New papers may take a few seconds to appear | Index by school, course, and time |
| Open a private PDF | One document and one reader | Honor the access revocation policy | Check permissions at the authority before granting download access |
| Enroll | One class and one student | No duplicates or overbooking | Run a transaction where the class data lives |
| Count views | One paper over one day | Totals may lag | Aggregate in batches if writes concentrate on one row |
| Search document text | Keywords, access scope, ranking | Results must keep private content confidential | Try database full-text search first |

The **source of truth** settles disagreements between copies. PostgreSQL might own metadata, publication status, and permissions. Object storage holds PDF bytes under versioned keys. You should be able to rebuild the cache and search index. If losing the index also loses the original titles, the index owns part of the data.

A relational database fits foreign keys, uniqueness rules, joins, and multirow transactions. Start with `schools`, `courses`, `documents`, `tags`, and `document_tags`. If `(school_id, course_code)` identifies a course, enforce uniqueness on the pair. If you repeat `school_id` on documents for fast filtering, use a composite foreign key so a document from school A cannot reference a course at B. Mark both columns `NOT NULL` for a mandatory relationship. Under PostgreSQL's default foreign key semantics, a null component can bypass the reference check. The application still needs to authorize the reader.

#### Derive a schema from functional dependencies

What does one row describe? Consider `Submission(student, class, attempt, school, school_name, score)`. Class IDs are globally unique. Each class belongs to one school, each student may submit several times, and each school has one current name. These assumptions give us the following functional dependencies.

- $(student,class,attempt)\to score$.
- $class\to school$.
- $school\to school\_name$.

$X\to Y$ means that in every valid state, two rows agreeing on $X$ must agree on $Y$. A single counterexample can disprove a dependency. A sample without duplicates cannot establish it. Schools may share a name, so we cannot reverse the third arrow.

A **superkey** determines every attribute. A **candidate key** is a superkey that loses this property if you remove any column. Choose one candidate as the primary key and enforce the others with appropriate constraints. Here $(student,class,attempt)$ determines the score, school, and school name. Drop any component and two attempts can match. Adding an auto-incrementing `id` shortens references. Keep `UNIQUE (student,class,attempt)` and require all three values.

| Normal form | Rule | Application |
|---|---|---|
| 1NF | Each position holds one value in its domain, with no repeating column groups | Use one row per attempt. Columns such as `score1` and `score2` or a list of scores complicate constraints |
| 2NF | Meet 1NF. Every attribute outside all candidate keys depends on each whole candidate key | `class` alone determines `school`. Move class facts out of submissions |
| 3NF | For every nontrivial dependency $X\to A$ on a single attribute, $X$ is a superkey or $A$ belongs to some candidate key | In the class table, `school` determines `school_name` even though many classes share a school. Give schools their own table |
| BCNF | The determinant of every nontrivial dependency is a superkey | Check dependencies among candidate-key attributes too |

A dependency $X\to A$ is trivial if $A$ already belongs to $X$. Our decomposition gives `Submission(student,class,attempt,score)`, `Class(class,school)`, and `School(school,school_name)`. We can check each original dependency within one table. This is **dependency preservation**. Joining on the keys with mandatory references recovers every submission exactly once. This is a **lossless join**. To see what can go wrong, split the data into `(student,class)` and `(student,score)`. For a student with different scores in two classes, the join produces four class–score pairs. Two never happened.

Now suppose the transcript must print the school's name at submission time, even after a rename. The `school` ID determines only the current name. Reference the historical version or store an immutable snapshot with the submission. The current name and the name at submission describe different facts.

Checking keys, dependencies, joins, and 3NF catches many design errors. Before decomposing further to BCNF, check what it would cost to enforce any rule that now spans tables. See [Silberschatz, Korth, and Sudarshan, Database System Concepts, chapter 7](https://www.db-book.com/slides-dir/PDF-dir/ch7.pdf) and [PostgreSQL constraints](https://www.postgresql.org/docs/current/ddl-constraints.html).

#### When is a separate read model worth maintaining?

With normalized data, renaming a school takes one update. Repeating its name on millions of papers creates millions of opportunities for inconsistency. If joins dominate response time, a read table with school names and download counts may still pay off. Document who updates it, how stale it can get, how to detect drift, and how long a rebuild takes. These costs belong in the decision to denormalize.

| Main workload | Try first | Reconsider when |
|---|---|---|
| Related records with cross-table rules | SQL and local transactions | Specific queries remain expensive after schema and plan changes |
| Attributes vary by paper type and readers usually need them together | A JSON column alongside relational keys | Many fields need filters or strict constraints |
| Expiring, rebuildable data accessed by key | A key–value store such as Redis | You need joins or flexible filtering, or the data exceeds the memory budget |
| Search words in text | An inverted index such as PostgreSQL full-text search with GIN | Tests show gaps in Vietnamese tokenization, spelling correction, ranking, or independent scaling |
| Aggregate a few columns across millions of rows | Summary tables, then consider a column store | Reports slow transactions or scans cost too much |

Online transaction processing (OLTP) runs many short transactions, often touching few rows. Online analytical processing (OLAP) reads large volumes for analysis. A small table may support both. Before adding an analytics store, compare enrollment latency with and without reports running under the same load.
