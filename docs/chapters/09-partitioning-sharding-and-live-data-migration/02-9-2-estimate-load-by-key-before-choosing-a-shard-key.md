
<a id="sec-9-2"></a>

### 9.2. Estimate load by key before choosing a shard key

Let $p_i$ be the fraction of requests for key $i$, $d_i$ the mean CPU seconds per request for that key, $h(i)$ its shard, and $\lambda$ total requests per second. CPU demand on shard $j$ is

$$
D_j=\lambda\sum_{i:h(i)=j}p_i d_i.
$$

CPU seconds per elapsed second give the average number of cores needed to keep up. Under overload, demand can exceed measured busy cores. The formula assumes one key and one shard per request. For multiple visits, add demand from every visit, including replication and retries that consume the resource. Repeat for other resources using the relevant quantity, such as bytes written or lock hold time.

Requests per second can stand in for demand when requests cost about the same. For $M$ shards and positive total demand, define skew as $K=\max_j D_j/(\sum_j D_j/M)$. Equal demand gives $K=1$. For unlike machines, compare demand with each machine's capacity too.

Suppose two shards each receive 500 requests/s. A uses 0.4 ms of CPU per request. B needs 2 ms for more complex permission checks. Demand is 0.2 and 1 core respectively, so $K=1/0.6\approx1.67$ even though request counts match. With one core per shard, B has exhausted its ideal CPU budget before background work. Verify this with per-shard CPU time, queues, and peak-hour latency.

Now consider 6,000 writes/s. Each shard has sustained 2,000 writes/s within the SLO under comparable load. Three shards are an ideal lower bound with no headroom. If one school accounts for 45% of writes and must stay together, its shard needs 2,700 writes/s for that school alone. Adding ten other machines leaves the limit in place. Upgrade the school's shard, reduce write cost, or split by class if the invariants are local to a class. If one class accounts for all 2,700 writes/s, even the last option fails.

| Routing rule | Good fit | What to test |
|---|---|---|
| Key range | Scans of neighboring values | Do increasing keys concentrate writes in the last range? |
| Key hash | Exact lookups on many independent keys | How many shards must answer a range query? |
| School-to-shard directory | Most reads stay within one school and large schools need individual moves | What happens when a router keeps an old mapping? |
| School and class together | A busy school must split while class transactions stay local | Where will a student's overview page fetch data? |

With `hash(key) mod M`, moving from $M$ to $M+1$ shards changes about $M/(M+1)$ of the assignments if hashes are uniform over the common period and existing shard numbers stay fixed. Of $M(M+1)$ residues, exactly $M$ give the same remainder under both moduli. Going from four to five machines can move 80% of keys.

Consistent hashing on a ring assigns each key to the next node. Add positions for a new machine while keeping the old ones fixed. Only ranges that pass to the new owner move. With balanced positions and equal weights, the expected fraction is about $1/(M+1)$ of keys. Byte volume and traffic can shift by different fractions. Multiple virtual positions reduce imbalance from uneven range sizes, but a single hot key stays together. An alternative with explicit placement is to fix many logical buckets and edit a bucket-to-machine directory. See how [Dynamo](https://www.allthingsdistributed.com/files/amazon-dynamo-sosp2007.pdf) distributes keys and replicas.
