
<a id="sec-10-3"></a>

### 10.3. Writes, expiration and stale refills

With [cache-aside](https://learn.microsoft.com/en-us/azure/architecture/patterns/cache-aside), readers check the cache and fill it from the source on a miss. Writers usually commit first and then invalidate the key. Deleting before commit lets a reader refill from the old database row. Even commit followed by deletion admits this race.

| Step | Reader R | Writer W |
|---|---|---|
| 1 | Misses, reads title version 7, pauses | |
| 2 | | Commits version 8 |
| 3 | | Successfully deletes the key |
| 4 | Stores version 7 with a fresh 600-second time to live (TTL) | |

The next reader may see v7. Reading a lagging replica or resetting TTL at several layers can extend the delay. Without renewal or explicit stale serving, TTL limits reuse **from the time the key was written**. Bounding staleness from the source commit requires a bound on how old that value already was.

Choose a remedy based on the consequence of a stale read.

- For recommendations, allow lag. Set a TTL, attach a source version or timestamp and measure time from commit to visibility through the API.
- For immutable data, version the key, as in `exam:42:v8`. Specify how readers find the latest version. A stale pointer can still lead to an old file.
- To reject an obsolete refill, retain a minimum acceptable version after each update. Check it atomically when storing. Keep it long enough to outlive old tasks. Comparing against the cached value alone fails when deletion removes that value. Read the authoritative source if maintaining this bound costs too much.
- A timestamped estimate can show remaining seats. To allocate the last one, check and write atomically at the source. Revoking access likewise requires a sufficiently recent authorization check before returning content.

If the writer dies after commit and before deletion, TTL alone may suffice for a public list. For retryable invalidation, see the outbox in Chapter 11. With *write-through*, the writing layer manages the cached copy and writes synchronously to the primary store before confirming success. Specify what readers see and how to repair a partial failure. Waiting for two independent application writes leaves a gap between them. With *write-behind*, the cache acknowledges a write before flushing it to the database. It must protect acknowledged data during that interval.

[Nishtala et al., *Scaling Memcache at Facebook*, NSDI 2013, §3.2.1](https://www.usenix.org/conference/nsdi13/technical-sessions/presentation/nishtala) describe a lease that permits a refill. Deleting the key invalidates the lease. Limiting lease grants also reduces competing refills. In the example, R must present a valid lease at step 4, so a deletion that has already arrived blocks the stale write. What if invalidation arrives late? Readers can still see old data between commit and invalidation. For infrequent, cheap reads, going directly to the source avoids implementing this protocol.
