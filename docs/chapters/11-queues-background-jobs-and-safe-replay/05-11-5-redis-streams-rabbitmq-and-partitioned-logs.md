
<a id="sec-11-5"></a>

### 11.5. Redis Streams, RabbitMQ and partitioned logs

| Question | Redis Streams with a consumer group | RabbitMQ classic or quorum queue |
|---|---|---|
| Where are unacknowledged deliveries? | The group's pending list references entries. Monitor it and reclaim abandoned work | The broker tracks outstanding deliveries on a channel and can redeliver after channel loss |
| Can you reread after ACK? | XACK clears pending state. The entry may remain until deletion or trimming | ACK retires that delivery on that queue. Arrange another queue or archive in advance for an independent copy |
| How do you manage slow work? | Implement claiming, retry schedules, quarantine and read limits | Bound unacknowledged deliveries with prefetch. Configure routing, retries and dead-lettering |
| What should you verify for machine failure? | Check persistence, replication, failover, memory limits and trimming with pending entries | Check queue type, replicas, durability, message properties, publisher confirms and unroutable messages |

RabbitMQ publisher confirms and consumer ACKs are independent. To detect a publication that reaches no queue, handle returns with `mandatory` or monitor an alternate route. Verify the binding to the **intended** queue as well. Read about [confirms and prefetch](https://www.rabbitmq.com/docs/confirms) and [quorum queues](https://www.rabbitmq.com/docs/quorum-queues). For Redis, check [XREADGROUP](https://redis.io/docs/latest/commands/xreadgroup/), [XAUTOCLAIM](https://redis.io/docs/latest/commands/xautoclaim/) and [persistence](https://redis.io/docs/latest/operate/oss_and_stack/management/persistence/). Too short an idle threshold can let two workers process the same job. Premature trimming can remove the payload before the group finishes.

If you already operate Redis and can replay a small workload from a jobs table, Streams may suffice. Compare RabbitMQ's routing and queue delivery in [11.6](#sec-11-6), Kafka's partitioned log in [11.7](#sec-11-7), and the recovery contracts in [11.8](#sec-11-8). Use the controlled redelivery and offset-replay evidence in [11.9](#sec-11-9) before choosing a production guarantee.

Each partition has its own order and offsets. Suppose a consumer processes offsets 41 and 42 concurrently. If it commits 43 as the next read position before 41 has a durable effect, a crash may skip 41. Advance only past a fully processed prefix or durably track unfinished items. Handle in-flight work during partition reassignment. With ordinary exclusive partition assignment, more consumers in a group than partitions cannot increase partition parallelism. One hot partition can still dominate. Benchmark products with comparable payload sizes, durability, replica counts, acknowledgment rules, concurrency, hardware and latency limits.

**Redelivery lab.** Use an isolated Redis instance supporting XAUTOCLAIM, a fresh stream name and an interactive `redis-cli` session. Replace `ENTRY_ID` with the ID returned by XADD.

```text
XGROUP CREATE demo:jobs encode 0 MKSTREAM
XADD demo:jobs * event_id e42 video_id v7
XREADGROUP GROUP encode w1 COUNT 1 STREAMS demo:jobs >
XPENDING demo:jobs encode
```

Simulate w1 stopping after writing its result and before acknowledging. Wait more than five seconds. This short threshold is for the lab.

```text
XAUTOCLAIM demo:jobs encode w2 5000 0-0 COUNT 1
XACK demo:jobs encode ENTRY_ID
XPENDING demo:jobs encode
XRANGE demo:jobs - +
```

On Redis 6.2.14, XPENDING initially reported 1. After more than five seconds, w2 received the same ID. XACK returned 1, XPENDING fell to 0 and XRANGE still returned the untrimmed entry. XAUTOCLAIM response fields vary by version. Compare IDs and pending counts.

Repeat with an application consumer. First increment a counter unconditionally. Then record an inbox entry and update the counter in one transaction. Two deliveries should produce one increment in the corrected version. Let w1 return late and test the stale publisher check. For RabbitMQ and Kafka, use the version-pinned failure cases in [11.9](#sec-11-9); compare broker delivery or offset state with the durable business effect, not just the client response.

A queue shows zero ready messages while videos remain unfinished. Is the system idle? Check unacknowledged or pending deliveries, ages of running jobs, retries, the DLQ, unsent outbox entries and published outputs. A consumer with high prefetch can hold a long private backlog.
