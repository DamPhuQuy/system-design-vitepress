
<a id="sec-13-4"></a>

### 13.4. Isolate failures and choose what can degrade

Use [the cascade experiment](#sec-13-8) to test which requests a breaker actually protects.

Suppose a database sustains 200 jobs/s for one query type and allows 100 ms of queueing. In a continuous-flow approximation with FIFO service and all capacity devoted to that work, clearing $Q$ jobs ahead takes $Q/200$ seconds. Test a queue limit near 20 jobs. Variable service times and work already in progress can push p99 well above this estimate. Check the age of the oldest job and the remaining deadline. Reject early when completion is already infeasible.

- **Bulkheads** reserve separate capacity for registration, search, and reports. If the cluster has 60 database connections for the application, three hosts with pools of 40 each exceed the budget. Start with a semaphore for background work and count temporary replicas during rollouts.
- **Load shedding** drops selected work at a limit. Finish accepted transactions first. Serve a timestamped older listing in read-only mode or defer thumbnails. If Redis fails, cap the requests that fall through to the database.
- A **circuit breaker** normally stays closed and passes calls. Once enough samples show excessive failures or latency, it opens and fails fast. After a pause, a half-open state allows a few probes. Restore traffic gradually on success or reopen on failure. Exclude invalid input from dependency health signals and stagger probes across replicas. A breaker helps with sustained failures when a fallback exists. Small services can often verify a timeout, semaphore, and retry cap more easily.

TủĐề can disable recommendations, defer email, or label an approximate seat count. Only the authoritative transaction can confirm a seat. Deny access to a restricted exam if permission checks are unavailable. See [Google SRE on handling overload](https://sre.google/sre-book/handling-overload/).

**Measure useful completions.** Follow the original operations that start in a window of $T$ seconds until all their deadlines pass. Count each operation ID once. Define goodput as $G=N_{good}/T$ operations/s. A good result reaches the user on time and leaves all write invariants intact. Count rejections, expirations, incorrect results, and unverified outcomes separately. Use a fixed classification order to avoid overlap. Also count attempts that actually reach the database. See [AWS on load shedding and goodput](https://aws.amazon.com/builders-library/using-load-shedding-to-avoid-overload/).

Suppose 12,000 operations arrive in 60 seconds. A long queue yields 11,400 correct completions, of which 7,200 arrive on time. A bounded queue rejects 2,000 early and yields 10,000 correct completions, of which 9,600 arrive on time. Goodput rises from 120 to 160 operations/s even though fewer operations eventually succeed. A contract that accepts submissions for later processing with a longer deadline could favor the other policy. If the same dorm always takes the rejections, aggregate goodput hides a fairness problem. Inspect groups at risk.

Repeat below, near, and above capacity. Return to the same baseline after each peak. Time both the return to normal latency and the clearance of expired work. A system that sustains goodput at peak but needs 20 minutes to recover may fail when enrollment waves arrive 10 minutes apart.
