
<a id="sec-23-2"></a>

### 23.2. A design that grows with demand

#### One department

Run the proxy, modular application, PostgreSQL, and a resource-limited worker on one host. Put large files in object storage. Keep jobs and the outbox in the database. Back up off the host, collect structured logs and route metrics, and probe from another machine.

Document the risk of losing the host. If the downtime budget allows time to restore, this may be acceptable. A requirement to survive host loss from day one rules out this design even at low CPU utilization.

```mermaid
flowchart TD
    U["Student"] --> P["HTTPS and Nginx"]
    P --> A["Application"]
    A --> D[("PostgreSQL")]
    W["Worker"] --> D
    A -->|"Grant temporary access"| U
    U -->|"Transfer files"| O[("Object storage")]
    W --> O
    D --> B["Off-host backup"]
```

Match the catalog index to its filters and ordering. For uploads, create a draft and a new object key, then verify the file before publication. Confirm enrollment only after commit. Let the worker claim durable jobs and replay them safely.

Deliberately lose a response and try again with the same operation ID. Compare the API result with a direct read from the authoritative store. Two caches can agree because both are stale.

#### One university

Suppose measurements show that one app instance meets the SLO up to 400 requests/s under the intended mix and that the database has spare capacity. Serve files through the CDN where access rules permit. Size the app tier using Chapter 3, check the total connection pool budget during rollout, and test host loss.

If one repeated query accounts for most of the CPU time, fix it and measure again before adding hosts. Identify routes that tolerate stale reads before introducing a read replica. Track the age of pending search updates and how often reads fall back to the primary.

#### Nationwide traffic

Break the 10,000 user requests/s down by route. Suppose public content accounts for 70% of requests and the CDN serves 90% of those from cache. Each miss reaches the origin once. The remaining 30% go straight to the app. The combined origin rate is

$$
10{,}000(0.7\times0.1+0.3)=3{,}700\text{ requests/s}.
$$

If file misses go directly to storage, the app sees just 3,000 requests/s. A full cache purge could raise the storage rate from 700 to 7,000 requests/s. Check origin limits, coalesce concurrent fills, and roll out content versions in stages. Account count alone gives no reason to shard.

The following option assumes measurements justify serving reads closer to users, processing jobs in the background, and running redundant app instances. Arrows show calls or labeled data transfers. One authority still allocates seats. To assess availability, add physical failure domains, administrative access paths, load balancer redundancy, and database failover.

```mermaid
flowchart TD
    U["User"] --> E["CDN and HTTP gateway"]
    E -->|"Files"| O[("Object storage")]
    E -->|"API"| L["Load balancer"]
    L --> A["App instances"]
    A -->|"Transactions and outbox"| P[("Primary")]
    A -->|"Reads that tolerate lag"| R[("Replica")]
    P -->|"Replicate"| R
    W["Worker with concurrency limits"] -->|"Claim jobs and save results"| P
    W --> O
    A -->|"Rebuildable data"| C[("Cache")]
```

**Design review.** Predict database load with the cache removed. Remove the replica and test primary failure. Disable external telemetry and see whether the API still serves traffic. Now require file access revocation within 30 seconds. Locate every copy that remains accessible, including any already delivered to clients. State which guarantees the system can still meet.
