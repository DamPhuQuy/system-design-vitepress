
<a id="sec-10-4"></a>

### 10.4. Memory, access patterns and overload

For $N$ keys averaging $\bar s$ bytes including per-entry overhead, allow $N\bar s$ bytes per copy. One million keys at 1,200 B each take 1.2 GB. Sample small and large keys. Measure process memory, fragmentation, replication buffers and snapshot peaks. Avoid double-counting overhead already included in resident set size (RSS). Plot hit ratio against RAM for the same trace. More memory rarely helps if every key is read only once.

Expiration follows time. Eviction frees capacity. LRU favors recent use and least frequently used (LFU) favors frequency. Redis approximates both policies. With `noeviction`, Redis may reject commands that need more memory. Before sharing a memory limit between job streams and disposable cache entries, check what can be evicted or rejected. See [Redis on maxmemory and eviction](https://redis.io/docs/latest/develop/reference/eviction/).

| Symptom | Likely cause | Experiment |
|---|---|---|
| Many keys expire in one second | Synchronized bulk fills | Spread TTLs within the allowed range and measure peak misses/s |
| One expiration triggers hundreds of queries | Readers miss together, causing a stampede | Coalesce fills per key and bound the wait. Process-local coalescing still allows one fill per process |
| Absent keys always reach the database | Empty results go uncached | Briefly cache “not found” within the right authorization scope. Invalidate on creation. Keep database errors distinct |
| One node saturates while peers sit idle | A hot key always maps to that node | Measure per-node skew and sample anonymized keys. Try a short local TTL if freshness allows |
| High hit ratio, saturated network | Large values or misses on large files | Measure byte hit ratio and size distribution. Consider a separate delivery path |

At 2,000 evenly spaced reads/s, an 80 ms refill leaves about 160 arrivals exposed to the same miss without coalescing. Spreading expiry across keys does little for this one hot key. Where stale data is acceptable, serve the previous copy during refresh. Set a maximum age and decide what happens if refresh fails.
