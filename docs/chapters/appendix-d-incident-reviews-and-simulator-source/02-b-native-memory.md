
<a id="answer-b"></a>

### B. Native memory

RSS increased by 33,896 KiB over 128 attempts, about 265 KiB per attempt. The short trace is consistent with several causes, including native retention, touched mappings and allocator reuse. The samples provide weak evidence about long-term Java heap retention because they lack comparable post-collection live sizes. Raising the heap can leave less room for native allocations under the same container limit.

Linear extrapolation gives $180/3=60$ minutes. Bursts, sibling processes, a lower ancestor limit or memory pressure can cut that time. Capture a short aligned series, the current release and cancellation mix while there is headroom. Stop the rollout, limit optional preview work or shift it to a known healthy build with spare capacity. Drain before a likely kill. A controlled restart can buy time if other replicas can absorb the work. It erases the process evidence.

In A, each cancelled call returns before freeing a 1 MiB block. No owner retains the pointer. The application counter measures allocated bytes minus released bytes for this single call site. It rises by exactly 16 MiB per batch. B releases the block on both paths. In a real library, use a common cleanup path or an ownership type that releases resources on every exit. Count ownership transfers, prevent double release, and test failures after partial allocation.

One Linux OpenJDK 21 run produced these results. Measurements vary with runtime, allocator and sampling overhead.

| Variant | Outstanding after each batch | RSS from warm to final | NMT total committed from warm to final |
|---|---|---|---|
| A | 16, then 32 MiB | 57,908 to 91,804 KiB | 118,927 to 119,428 KiB |
| B | 0, then 0 MiB | 56,896 to 57,968 KiB | 118,130 to 120,998 KiB |

The broken run added only 501 KiB to reported NMT commitment. The repaired run added 2,868 KiB. Ranking these runs by NMT alone would point in the wrong direction. The allocation balance, inspection of the early return and the matched intervention establish this fixture’s cause. At one cancellation in eight, A loses 8 MiB per batch. All-success batches should leave zero outstanding in both variants.

For release evidence, replay the original mix and the changed cancellation mix. Require balanced allocations after each drained batch, correct output and cancellation semantics, and a stable memory envelope over repeated cycles at the intended concurrency. Set the envelope from actual headroom and a rollback reserve. RSS need not immediately fall when objects are freed. The single-threaded counter here would need synchronization and wider coverage in a real service.

For the transfer problem, compare cgroup file, anonymous and kernel charges with process mappings and other tasks in the same group. Repeat the same files, then an equal-sized disjoint set. Check reclaim pressure, latency and limit events. Growth concentrated in reclaimable file cache with healthy latency may need observation only. Rising anonymous charges in a sibling process change the investigation. Unacceptable pressure during scans may justify limiting scan concurrency while investigating locality. Reusing the cancellation fix requires fresh evidence linking growth to that path.

[Return to incident B](#sec-23-8)
