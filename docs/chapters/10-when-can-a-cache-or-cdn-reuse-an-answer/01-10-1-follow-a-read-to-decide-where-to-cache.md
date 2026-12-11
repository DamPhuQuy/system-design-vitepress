
<a id="sec-10-1"></a>

### 10.1. Follow a read to decide where to cache

| Location | Work a hit saves | Cost or limitation |
|---|---|---|
| Browser | A fresh copy can save the entire network trip | Hard to revoke content already delivered |
| Content delivery network (CDN) edge | A trip to the origin and sometimes application work | Copies split across regions and variants. You still pay for delivery |
| Process memory | A network call to a shared store | Processes can hold different versions |
| Shared Redis instance | A query or computation downstream | Network round trip, memory, timeout handling |
| Database and OS buffer caches | Reading blocks from disk | The database still runs the query, checks row versions and returns results |

Run an indexed query again with warm data. If sending the PDF takes most of the time, Redis in front of the database will save little. If building the same list of popular papers takes 90% of the CPU, cache the result or maintain a summary table. Measure how much work each option removes.

The *working set* is the data a workload touches during a given interval. A small, stable working set favors **temporal locality**. Readers return to items before eviction. A disk page that brings neighboring rows into memory can also exploit **spatial locality**. One report scanning millions of rows may evict frequently used transaction data.

Try an exact least recently used (LRU) cache with two equal slots, initially empty, with no expiration. In `A A B B C C`, the second read of each key hits. In `A B C A B C`, all six reads miss. Both sequences have the same key counts. With three slots the last three reads of the second sequence hit. Before buying RAM, replay an anonymized trace that preserves order, sizes, writes and expirations. Shuffling can erase the behavior you want to measure.

A CDN routes each request to a point of presence selected by network policy. The edge checks memory or disk. On a miss, it asks an upstream cache if available, then the origin server. Each layer may store the response on the way back. If 20 cold edges independently fetch the same 100 MB file, the origin sends 2 GB. A shared cache near the origin that coalesces duplicate requests could cut this to 100 MB. It still sends the bytes out to the edges and adds a hop on a miss. Measure traffic at each layer.
