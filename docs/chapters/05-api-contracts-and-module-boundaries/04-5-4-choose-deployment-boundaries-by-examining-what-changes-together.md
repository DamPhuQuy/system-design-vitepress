
<a id="sec-5-4"></a>

### 5.4. Choose deployment boundaries by examining what changes together

TủĐề can start as one deployable application with modules for the catalog, enrollment, document processing, and notifications. Each module owns its rules and writes. Checking capacity and recording enrollment belong in one transaction. Notification can wait.

In Spring, keep the endpoint, input and output types, and handler together when they change together. Introduce narrow interfaces where several callers share behavior or an external dependency warrants one. A folder per feature can still hide circular dependencies if modules write directly to each other's tables.

| Observation | First change to try | Evidence for a separate process or service |
|---|---|---|
| Transcoding consumes CPU during enrollment | Limit jobs or reschedule them | The work needs separate resource limits and scaling. A worker can share the repository |
| Notification changes delay enrollment releases | Isolate the module and test its contract | Two teams need independent deployment and can own separate APIs, data, and on-call duties |
| Two modules always change the same invariant together | Redraw the transaction boundary | Split only after defining intermediate states and handling partial failure |

To extract a module gradually, put an interface in front of it, measure a baseline, and send authorized copies of read-only traffic to the new implementation. Compare results, shift traffic gradually, and retire the old path. For writes, identify one authority per record at each stage. Plan synchronization and reverse migration before promising rollback. [Martin Fowler's Monolith First](https://martinfowler.com/bliki/MonolithFirst.html) describes the circumstances behind this approach.

**Lab.** Send two enrollments with the same key, then a different key for the same person. Reuse the original key with changed content. Finally, drop a response after commit and query status. Record HTTP outcomes and count active rows.

**Pass criteria.** Identical retries recover the contracted result. A second key cannot create a second seat. Changed content under the original key fails. After an ambiguous result, the student can obtain a sufficiently fresh status. A test that checks only 2xx responses misses the invariant.
