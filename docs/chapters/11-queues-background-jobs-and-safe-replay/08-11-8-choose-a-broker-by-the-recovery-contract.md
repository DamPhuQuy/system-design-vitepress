
<a id="sec-11-8"></a>

### 11.8. Choose a broker by the recovery contract

“A queue” and “a log” describe useful abstractions, not complete guarantees. Make the required outcome explicit first: what is accepted, what may be lost, who needs each copy, how long it must be replayable, what ordering is required, and how a failed effect is reconciled. Then map the contract onto the product configuration.

| Decision | RabbitMQ queue | Kafka topic/partition | Redis Streams group |
|---|---|---|---|
| Work distribution | Consumers on one queue compete for deliveries | Consumers in one group split partitions; each assigned partition has one group member at a time | Group consumers read entries and maintain pending-entry state |
| Independent readers | Bind separate queues to route independent copies | Create separate consumer groups over retained partitions | Create separate consumer groups, subject to entry retention/trimming |
| Order | Queue order is affected by concurrent consumers, retries, and priorities | Order and offset are per partition; key determines placement | Stream IDs order appended entries; parallel work can complete out of order |
| Recovery state | Unacked deliveries return to the queue after channel/session loss; ACK removes delivery there | Committed group offset plus retained log; replay by seeking an offset | Pending-entry list plus retained stream entry; reclaim abandoned work |
| Main operational concern | Routing correctness, queue growth, unacked prefetch, poison messages | Partition balance, ISR/retention, offset discipline, rebalance and lag | Persistence/replication, pending ownership, trimming and reclaim thresholds |

Use RabbitMQ when exchange routing, broker-managed work delivery, and queue-level backpressure fit the workload. Use Kafka when several independent applications need their own position in retained, ordered partitions and you can define keys, offsets, retention, and replay. Use Redis Streams when the operational simplicity of an existing Redis deployment is valuable and its persistence, memory, replication, and retention behavior meet the recovery contract. None is automatically the authoritative business record. A database jobs table is still a reasonable choice when it is simple, load is modest, and transactional ownership is more important than adding a broker.

#### Work through the same failure in each design

An outbox relay publishes event `e42`, receives no reply, and restarts. In RabbitMQ it republishes with `e42`; the queue may contain one or two copies, and the consumer deduplicates its effect. In Kafka it republishes with `e42`; producer idempotence handles supported transport retries within one producer identity, while application-level relay restart still needs stable identity or a transactional/CDC design to prevent duplicate logical events. In Redis Streams, a relay can append again after losing its response; the consumer uses `e42` for deduplication. In all three, the event ID and effect boundary matter more than a delivery counter.

Now let a consumer commit a local effect and die before acknowledging. RabbitMQ can redeliver. Kafka can replay from the earlier committed offset. Redis can leave the entry pending for later claim. All three can repeat the effect unless the consumer records the event ID atomically with its local change or the effect is naturally idempotent. Moving the acknowledgment earlier trades duplicate risk for loss risk. It does not remove the boundary.

For each broker, retain the payload for at least the longest outage and replay window the service promises. For RabbitMQ, an ACK removes that queue's delivery; use an archive or another queue before it is consumed if independent replay is required. For Kafka, consumer position is independent of log retention, so calculate whether the group can recover before data expires. For Redis Streams, `XACK` clears pending state but does not guarantee that trimming will preserve an entry forever. Check all groups before trimming.

#### Compare capacity and failure recovery, not just peak throughput

Benchmark the same end-to-end workload: payload size and distribution, routing fanout or number of groups, partition/queue count, key skew, arrival pattern, concurrency, durability and acknowledgment settings, retry policy, retention, hardware, network, and consumer effect. Record publisher latency, useful completed effects, duplicate rate, oldest unfinished age, p50/p95/p99 end-to-end latency, and backlog under a broker or consumer interruption. A faster benchmark with weaker durability or no retries is a different contract.

Suppose live arrival is $\lambda=80$ jobs/s and measured useful capacity after recovery is $C=110$ jobs/s. A backlog of $Q=36{,}000$ jobs drains in approximately $36{,}000/(110-80)=1{,}200$ seconds, or 20 minutes. To clear it within 10 minutes while arrivals continue requires $C \geq 80+36{,}000/600=140$ jobs/s. Then check whether the database and remote provider can sustain that rate. If they cannot, reduce admission, split work into priority classes, or extend the recovery objective; adding consumers only moves the queue downstream.

For an entity that must be processed in order, verify partition/key/queue assignment and concurrent handler behavior with `A1`, `A2`, then a retry of `A1`. A version check at the destination can make late writes harmless for snapshots. Deltas such as “subtract one seat” cannot simply discard an older event because a newer version arrived first. Detect gaps and replay missing deltas, or rebuild state from an authoritative snapshot plus a known complete suffix.

#### Transfer exercises

1. A RabbitMQ publisher gets a confirm, but its queue depth does not change and no consumer logs the event. Name two checks that distinguish a returned, unroutable message from a publication routed to the wrong queue. State which signal each check uses.
2. A quorum queue has three replicas. One replica is down; the other two continue. What guarantee is being used? What should happen if a second replica becomes unreachable? Explain why a single replica in a partition should not accept writes as though it still had quorum.
3. Fresh messages arrive at 250/s. During an outage, 12% of first attempts fail. Each failed first attempt triggers exactly one retry. Estimate attempt demand and check whether 300 attempts/s of capacity has headroom. State why “12% fail” may be a poor forecast during a correlated outage.
4. A Kafka group has 12 partitions. One partition receives 60% of traffic and is four times slower per record than the others. Why can adding another consumer leave lag almost unchanged? Suggest two changes, and name the ordering tradeoff of each.
5. A consumer has a committed offset at 5 million, but the topic's earliest available offset is now 6 million. What does this establish? Give two safe recovery paths and one unsafe shortcut.
6. A Kafka consumer writes to PostgreSQL and then commits its offset. It crashes between those steps. What should the database transaction store to make replay safe? Would Kafka's transaction alone atomically include that SQL write?
7. A notification queue has 0 ready, 8,000 unacknowledged, and oldest event age of 22 minutes. Is it caught up? Which consumer setting and application evidence would you inspect first?

**Check your answers.** For a mandatory publication on an intact channel, RabbitMQ returns an unroutable message before confirming it. Correlate returns with the publication. Without mandatory routing and reliable return handling, silence proves little. Check alternate routes, bindings and destination receipts by event ID. Aggregate counters alone cannot locate a particular message. Two of three quorum members may progress under the configured quorum; without the majority, availability yields to safe write authority. A second loss removes the majority. One worker at 250 jobs/s with 12% retries needs roughly $250\times1.12=280$ attempts/s, leaving only 20 attempts/s of nominal headroom; failure correlation can raise retries and lower service capacity at once. A hot Kafka partition limits the group to that partition's service rate; repartitioning by a more balanced key raises parallelism but can weaken per-entity order, while reducing work per record can preserve the key. The offset gap establishes that the requested history is unavailable under current retention; rebuild from a snapshot plus retained changes or from the authoritative source, not an unexamined reset to earliest. Store an inbox/event ID with the SQL effect in one PostgreSQL transaction; a Kafka transaction does not include arbitrary SQL. Eight thousand unacknowledged messages are still in flight; inspect prefetch, blocked workers, process memory/executor queues, and committed business results before concluding progress.

These exercises prepare the reader for the controlled replay in [11.9](#sec-11-9). For provider-specific behavior, use official [RabbitMQ documentation](https://www.rabbitmq.com/docs/4.0) and [Apache Kafka 4.0 documentation](https://kafka.apache.org/40/documentation/), and check the exact release deployed.
