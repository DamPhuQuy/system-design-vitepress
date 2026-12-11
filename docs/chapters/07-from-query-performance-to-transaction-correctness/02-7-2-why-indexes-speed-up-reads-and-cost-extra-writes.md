
<a id="sec-7-2"></a>

### 7.2. Why indexes speed up reads and cost extra writes

The database moves pages between storage and memory. A sequential scan reads successive pages. A B-tree keeps keys in order, with each internal page pointing to several children. For $L$ leaf pages and roughly uniform fan-out $b>1$, a root-to-leaf path has about $\lceil\log_b L\rceil$ edges. With $L=10^6$ and $b=100$, it takes about three. The root may already be in memory. At the leaf, the database still scans matching keys, may fetch table rows, and checks which versions are visible. Three edges tell you little about disk reads or milliseconds.

For a table with $N>0$ rows, define selectivity as the matching fraction $s=n_{match}/N$ before any result limit. At large $s$, one sequential scan may cost less than scattered reads. With `ORDER BY ... LIMIT 30`, an index in the right order can still win by stopping early. PostgreSQL can also use a bitmap scan to group row locations by page. The best plan depends on key distribution, order, result size, and cache state.

A covering index holds all the columns a query needs. Adding `INCLUDE (title)` to the listing index below stores titles at the leaves without changing key order. A PostgreSQL Index Only Scan may still visit the table to check visibility on pages lacking the all-visible flag. Compare `Heap Fetches`, index size, and title update speed. A frequently updated table may gain little. See [Index-Only Scans](https://www.postgresql.org/docs/current/indexes-index-only-scans.html).

When indexed data changes, the database maintains the affected indexes. Measure storage, write-ahead log (WAL) volume, and write throughput before and after. Two useful ratios are

$$
WA=\frac{B_{\mathrm{written}}}{B_{\mathrm{changed}}},\qquad
SA=\frac{B_{\mathrm{physical}}}{B_{\mathrm{live}}}.
$$

Write amplification (WA) divides bytes written at the layer under study by logical bytes changed. Space amplification (SA) divides physical storage by live logical bytes.

If the application changes 100 MB and the device receives 380 MB of writes, including background work over the same cycle, $WA=3.8$. State how you count WAL, replicas, and compression.

A log-structured merge tree (LSM-tree) typically accepts writes into memory alongside a durable log, then flushes sorted files. Compaction merges and rewrites files to reclaim space and limit how many files a read must inspect. That adds background writes. Track outstanding compaction work and p99 latency over a sustained write load. The first few seconds can hide this cost. See [RocksDB compaction](https://github.com/facebook/rocksdb/wiki/Compaction) and [PostgreSQL multicolumn indexes](https://www.postgresql.org/docs/current/indexes-multicolumn.html).
