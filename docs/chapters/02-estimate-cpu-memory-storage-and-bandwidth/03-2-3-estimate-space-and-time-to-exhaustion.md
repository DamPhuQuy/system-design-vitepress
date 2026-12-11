
<a id="sec-2-3"></a>

### 2.3. Estimate space and time to exhaustion

kB, MB, GB, and TB use powers of 1,000. KiB, MiB, and GiB use powers of 1,024. One byte is eight bits.

An append-only stream at $w$ records/s, $b$ bytes/record, and $t$ seconds of retention holds roughly $wbt$ logical bytes once steady, assuming timely deletion. For updates, separate live data, old versions, and change logs.

At 20 events/s, 500 B each, 30 days yields 25.92 GB. Suppose compressed tables and indexes occupy 1.4 times payload. Two full copies need 72.576 GB. To leave 25% free, divide by 0.75 for 96.768 GB before WAL, temporary space, and backups. Multiplying by 1.25 leaves only 20% free. Check each disk separately.

With positive net growth $g$ in bytes per time unit,

$$
t_{\mathrm{left}}=\max(0,(B_{\mathrm{free}}-B_{\mathrm{reserve}})/g).
$$

With 120 GB free, 40 GB reserved, and growth of 4 GB/day, you have 20 days. An index rebuild needing 60 GB of scratch space changes the schedule. For $g\le0$, a linear forecast gives no future exhaustion date. Check inodes, cleanup cycles, retained WAL, and forecast error.

**Disk.** At one layer, bytes/s equal completed I/O operations per second (IOPS) times mean bytes per operation. At 3,000 random 8 KiB operations/s, expect 23.44 MiB/s before other overhead. A drive rated for 500 MB/s sequential reads can still stall on `fsync`. Measure queue depth, latency, read/write mix, OS caching, and volume limits. Four physical operations per transaction after caching and write merging imply 2,600 IOPS at 650 transactions/s. Measure the conversion from queries to transactions first.

**Memory.** Budget for the hot working set, live heap, allocations between collections, native memory, stacks, buffers, page cache, and reserve. At 64 KiB per connection, 10,000 connections consume about 625 MiB in buffers. If 5% of clients fall behind by another 2 MiB each, add 1,000 MiB. Inspect resident memory, container limits, reclaim pressure, and out-of-memory kills. Avoid counting shared pages twice. Virtual address space can far exceed resident RAM.
