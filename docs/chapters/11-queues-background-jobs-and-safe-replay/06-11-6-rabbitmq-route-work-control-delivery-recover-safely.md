
<a id="sec-11-6"></a>

### 11.6. RabbitMQ: route work, control delivery, recover safely

RabbitMQ is often chosen when applications need broker-managed routing and a worker should receive one delivery from a queue. To reason about it, follow one publication through four places: an exchange, a binding, a queue, and a consumer. A publisher sends to an exchange, not directly to a subscriber. The exchange evaluates the routing key against its bindings and routes the message to zero, one, or several destinations. A queue holds deliveries until consumers receive and acknowledge them.

#### Routing is a correctness decision

An exchange does not retain an independent copy of every message. The destination queue is the place where work waits. Common AMQP 0-9-1 exchanges behave as follows:

| Exchange | Matching rule | Example |
|---|---|---|
| Direct | Exact routing-key match | `video.ready` routes to a binding with `video.ready` |
| Topic | Dot-separated words; `*` matches one word and `#` matches zero or more | `video.*` matches `video.ready`, not `video.rendition.ready` |
| Fanout | The key is ignored. Each distinct routed queue receives one copy, even if several bindings reach it | Search and notifications each receive `VideoPublished` |
| Headers | Message headers and binding arguments determine a match | Route by format or tenant class without a routing-key convention |

A queue can be bound to several exchanges, and an exchange can be bound to other exchanges. A routing-key typo may therefore produce a valid publisher confirmation while no intended queue receives the message. With AMQP 0-9-1, `mandatory=true` asks the broker to return a message that routes to no queue. Handle the `basic.return` and its reason as well as the publisher confirmation. An alternate exchange can provide a fallback route, but it needs an operator and a replay policy. Verify the intended binding, not just that some queue got a copy. The RabbitMQ [exchange guide](https://www.rabbitmq.com/docs/exchanges) and [AMQP concepts tutorial](https://www.rabbitmq.com/tutorials/amqp-concepts) describe these rules.

Imagine one `VideoPublished` fact must update search and send a notification. Bind two durable queues to a fanout exchange. Each queue has an independent consumer and acknowledgment state. Search can advance while notifications wait. Shared disk, memory alarms and publisher flow control can still affect both paths. Plan retries, retention, monitoring and replay for each queue. If both functions compete on one queue, they divide the work; neither receives every event. This distinction is the routing equivalent of giving independent Kafka consumer groups the same topic.

#### A confirmation is not an end-to-end receipt

There are several separate choices behind a durable publication:

1. Declare an exchange and queue that survive broker restart. A durable queue declaration alone does not make a message persistent.
2. Publish with persistent delivery mode when the queue type uses that message property for restart recovery. A non-durable queue or transient message can be lost across restart even if a producer received a confirmation.
3. Enable publisher confirms and wait for the broker's response. For a quorum queue, a positive confirm follows acceptance by a quorum of queue replicas. For other queue types, the guarantee differs. A confirm is not proof that a consumer processed the message.
4. Check routing separately. Use `mandatory` and process returned messages, or use a deliberate alternate exchange. A confirm can also report that an unroutable publication was handled.
5. Have consumers use manual acknowledgments and acknowledge only after the effect meets the application's completion condition.

If the connection fails before the publisher sees a confirmation, the result is unknown. The broker may have stored the message and lost only the reply. Retransmit with the same stable business event ID, then deduplicate at the consumer or make the effect idempotent. A delivery tag is scoped to its channel and is not a stable event ID. RabbitMQ's [confirms guide](https://www.rabbitmq.com/docs/4.0/confirms) and [reliability guide](https://www.rabbitmq.com/docs/4.0/reliability) explain the separate producer and consumer directions.

Consumer acknowledgments have the same uncertainty. If a consumer commits its database transaction and crashes before the ACK reaches RabbitMQ, the broker can redeliver. If it ACKs first and crashes before the database commit, work can be lost. Put the business effect and a unique inbox record in one local transaction, then ACK. This protects that database boundary. An email or payment API remains outside it; use the provider's idempotency support or reconcile before retrying.

#### Queue type, failure domains, and order

In RabbitMQ 4.0, a classic queue is a single queue process and is not a replicated high-availability queue. Do not rely on the removed classic mirroring feature. A quorum queue replicates queue state with Raft and needs a majority of its members to make progress. For three replicas, two must be available and communicating. A network partition that leaves one replica on one side does not give both sides safe write authority. Put replicas in separate failure domains only when those domains and the network path are actually independent. Quorum increases the number of machines and network writes involved; benchmark it at the durability and latency settings the service will use.

Queue durability, message persistence, and replication are separate properties. Write them down rather than calling the queue simply “durable.” A durable queue with persistent messages addresses restart recovery; a quorum queue addresses replicated queue availability and data safety under its quorum assumptions. Neither is a backup against an authorized deletion, bad application event, or retention policy that removes needed work. Retain a source of truth and rehearse recovery.

Do not promise a single global processing order with multiple consumers. A queue preserves enqueue order in ordinary delivery, but concurrent consumers finish in a different order; requeue and redelivery can move a message behind later messages; priorities can reorder dispatch. For per-order or per-video ordering, route each entity consistently to one queue and serialize its updates, or include versions and reject stale updates at the destination. A single active consumer can simplify order but caps parallelism. Test the exact behavior you require.

#### Bound delivery, retries, and dead letters

AMQP 0-9-1 manual acknowledgment with `basic.qos` prefetch limits unacknowledged deliveries according to its scope. For RabbitMQ quorum queues, use per-consumer QoS because global channel QoS is unsupported. The broker also caps quorum-queue prefetch at 2,000. `basic.get` is a pull request and is not limited by QoS prefetch. These are RabbitMQ implementation details, so check the exact server release in the [consumer acknowledgements guide](https://www.rabbitmq.com/docs/confirms) and [quorum queue guide](https://www.rabbitmq.com/docs/quorum-queues). Prefetch controls throughput and outstanding work. If a consumer moves deliveries into a large in-memory executor, the broker still counts them as unacknowledged while other consumers may sit idle. A prefetch of zero means no protocol limit for push consumers. Add an application bound if you use it. Size prefetch with message size, processing time, memory, fairness and failure recovery in mind.

On failure, `basic.reject` or `basic.nack` can reject a delivery, with `requeue` deciding whether it returns for another attempt. Immediate requeue is not a delay mechanism. A poison message can cycle rapidly, consume CPU and disk, and starve healthy work. Use bounded attempts with increasing delay and jitter, then route exhausted or malformed work to a quarantine/DLX with the original ID, reason, attempt count, and timestamps. A dead-letter queue is not proof that the business task finished. Inspect it, assign an owner, fix the cause, and replay at a controlled rate.

Be precise about RabbitMQ version and dead-letter guarantees. RabbitMQ 4.0 quorum queues have a default delivery limit of 20; a message that exceeds the limit is dropped unless a dead-letter route is configured. In 4.0, both `basic.reject` and `basic.nack` with requeue count toward the limit. RabbitMQ 4.3 changed this behavior: `basic.nack` no longer increments the failure count, while `basic.reject` does. A transient retry policy that relies on the delivery limit can therefore behave differently after an upgrade. Check the [RabbitMQ 4.0 release explanation](https://www.rabbitmq.com/blog/2024/08/28/quorum-queues-in-4.0) and the [4.3 quorum queue guide](https://www.rabbitmq.com/docs/4.3/quorum-queues) against the exact broker release. Quorum dead-letter transfer is at-most-once by default; an at-least-once dead-letter strategy has extra configuration and resource constraints. It can also produce duplicates when the target's confirmation is lost. Choose and test the policy with the deployed release.

#### Operate what is waiting

Monitor at least ready messages, unacknowledged messages, oldest ready age, consumer count, publish and delivery rates, redeliveries, rejected and dead-lettered counts, queue capacity alarms, and publisher-confirm latency. A ready count of zero does not mean the work is finished: consumers can hold unacknowledged messages, jobs can be delayed, or the outbox relay can still have unpublished rows. Alert on age and growth, not only a large absolute depth. Compare accepted, completed, cancelled, and quarantined business job counts across a time window.

Let $Q$ count unfinished logical jobs, $\lambda_e$ count fresh jobs/s and $C$ measure distinct useful completions/s at the current concurrency. Retries consume capacity but add no new logical jobs. Assume no drops or other terminal exits. If $C > \lambda_e$, a fluid estimate for backlog drain is

$$
T_{drain} \approx \frac{Q}{C-\lambda_e}.
$$

For example, 18,000 jobs, 70 arrivals/s, and 100 useful completions/s imply about $18{,}000/(100-70)=600$ seconds to drain, assuming those rates hold and the jobs have similar costs. Dividing by 100 gives 180 seconds only if new arrivals stop. If the backlog has a deadline $T$, provision for $C \geq \lambda_e + Q/T$, then include worker startup and downstream limits. It is not safe to add consumers past a database, API, or provider's sustainable rate.

With $c$ busy slots and mean occupancy $s$ slot-seconds per attempt, estimate $c/s$ attempts/s. If $p$ is the measured number of distinct useful completions per attempt, use $C\approx pc/s$ jobs/s at that load. For example, 125 attempts/s at $p=0.8$ gives the 100 useful completions/s above. This is not a promise of p99 latency. Lock contention, message-size variation, retries, and a hot key can lower useful throughput. Measure completed business effects, not just ACKs or deliveries. Chapter 11.9 contains the local broker replay labs; use its evidence to compare broker state with application results.
