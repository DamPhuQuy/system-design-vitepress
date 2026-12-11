
<a id="sec-22-2"></a>

### 22.2. Where would you put a second VPS?

Suppose Nginx, the backend, PostgreSQL, Redis, and workers share a host. Files live in object storage. What should move first?

| Evidence | First experiment | When to split | New risk |
|---|---|---|---|
| Encoding raises p99, runnable tasks, and CPU throttling | Limit worker concurrency and CPU | Move workers if the API still suffers | File traffic and job age during worker loss |
| Long pool waits while code calls the network | Shorten transactions and measure hold time | Move the database if I/O contention or administration warrants it | Extra round trips and ambiguous disconnects |
| Cache pressure evicts hot DB pages | Cap memory and remove low-value keys | Move cache if benefits survive network latency | A cache outage floods the DB |
| Users must survive app failure | Automate rebuilds and test recovery | Add an app behind a load balancer if dependencies survive | Shared ingress, primary, DNS, credentials |
| Data loss matters more than API downtime | Back up outside the failure domain and rehearse point-in-time recovery | Add a replica if measured recovery still misses targets | Unsafe promotion and operational cost |

Redis eviction may be fine for cache entries and disastrous for queued work. Separate memory and durability policies. Logical databases in one Redis process still share resources and failures. A PostgreSQL job table may be simpler than operating two Redis clusters.

Putting Redis beside the worker shortens some calls. The app now crosses the network for sessions or cache lookups, and a single failure can remove both functions. Count calls on the busiest path.

**Example.** Moving the database adds 1.5 ms per round trip. A request with 21 sequential trips gains about 31.5 ms. Batching into two trips cuts that to about 3 ms. Look for repeated queries in the trace before blaming the language or network.
