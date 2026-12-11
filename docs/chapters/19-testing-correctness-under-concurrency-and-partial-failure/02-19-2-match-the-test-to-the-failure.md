
<a id="sec-19-2"></a>

### 19.2. Match the test to the failure

| Scope or technique | TủĐề example | Limits of the evidence |
|---|---|---|
| Unit | Use a fake clock to test the exact closing instant | Misses database locks and time zone settings |
| Property-based | Generate enrollments, cancellations, retries, and changes of user. Compare each step with a small set model. Save the seed and shorten failing sequences | Concurrent execution also requires checking possible interleavings |
| Integration | Run a migration and two real transactions on PostgreSQL with the target isolation level | A mock repository can hide deadlocks, uniqueness violations, and rollback behavior |
| Contract | Check that an old consumer reads a new event. Verify types, units, optional fields, and what `accepted` means | Schema-valid JSON can still violate a business rule |
| End-to-end | Sign in, upload, wait for processing, and download through a URL that checks permissions. Include a user whose access was revoked | Covers a few journeys across real boundaries |
| Post-deployment reconciliation | Verify enrollments and look for undelivered events, files without metadata, and metadata without files | Finds consequences after the fact. Record repair decisions and define who can apply them |

Unit, integration, and end-to-end describe scope. Property-based testing describes how you generate and judge cases. You can combine them, for example by generating sequences against a real database.

Run most cases at the cheapest level that reproduces the failure. After a significant incident, keep a regression test that fails on the faulty version. [Google SRE, Testing for Reliability](https://sre.google/sre-book/testing-reliability/) explains how production observations complement these tests.

For authorization, cross owners, classmates, outsiders, and administrators with read, edit, download, and delete operations. After changing permissions, test direct access and cached responses. A single private document leak should block release even if the aggregate error rate barely moves.
