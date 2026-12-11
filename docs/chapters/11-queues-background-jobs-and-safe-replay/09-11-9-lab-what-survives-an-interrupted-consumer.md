
<a id="sec-11-9"></a>

### 11.9. Lab. What survives an interrupted consumer?

An account receives a credit. The worker commits the credit and stops before it records progress with the broker. On restart, should it apply the credit again? The safest answer depends on evidence at the destination. An attempt ID changes when the sender retries. Keep the original business event ID stable across retries, redelivery and manual replay.

The companion `11-brokers/` contains a SQLite destination and two real broker clients. Its README explains local setup, cleanup and changed cases. Start with `python3 11-brokers/replay.py ledger`. Then run the RabbitMQ and Kafka modes against disposable loopback nodes. Each experiment creates its own resources. Use fresh evidence directories.

```sh
python 11-brokers/replay.py rabbit --out my-rabbit
python 11-brokers/replay.py kafka --out my-kafka
```

**Write your prediction before the first run.** Draw four columns for input identity, delivery evidence, committed effect and broker progress. After each step, cover one column. Which conclusions can you still defend?

#### RabbitMQ. A confirmed publish and an unacknowledged effect

1. Publish with mandatory routing to a missing destination. Observe the return. Publisher confirmation alone would leave routing ambiguous.
2. Send a persistent message through the default exchange to a declared quorum queue and wait for publisher confirmation.
3. Pull it with manual acknowledgement. Insert the inbox ID and a credit of 5 in one SQLite transaction. Close the delivery channel after commit without sending the acknowledgement.
4. Read on a new channel. Check the redelivery indication, compare the stored payload, suppress the duplicate credit and acknowledge using the new channel's delivery tag.
5. Query the ledger independently. An empty ready queue by itself cannot distinguish a successful effect from a premature acknowledgement.

The local run produced one mandatory return, one redelivery and one credit of 5. The test uses a controlled channel close and a pull consumer. It cannot establish prefetch behavior under load, loss during a node crash or the availability of a replicated fleet.

#### Kafka. The highest finished offset hides a hole

The fixture creates a fresh ordinary topic with one partition and two records. A consumer explicitly assigned to that partition reads both. Auto-commit is off. The two credits are independent, so the second can finish first. If order itself carries meaning, enforce it separately.

| Moment | Next local fetch position | Committed next offset for the worker group | Durable credits |
|---|---:|---:|---|
| First poll and explicit checkpoint at the beginning | 2 | 0 | None |
| Offset 1 completes before 0 | 2 | 0 | 7 |
| Reopened consumer fetches both and applies missing work | 2 | 0 | 5 and 7 |
| Both outcomes verified and checkpoint advanced | 2 | 2 | 5 and 7 |

The observed run matched this history. A second group still read both retained records. If the first worker had committed 2 immediately after finishing offset 1, normal group restart would skip the missing credit at 0. Offset differences are positions in a log. This example has consecutive visible records. Compaction, transaction markers and isolation can leave gaps.

Both runs used a single broker. The Kafka test manually assigns a partition and deliberately closes the client. It leaves group rebalancing, retention expiry and transaction aborts open. The [next lab](#sec-11-10) isolates a leader change. The SQLite inbox works because the effect shares its commit. For an external payment or email, require a recipient-side idempotency contract or reconcile unknown outcomes before replay. See [RabbitMQ acknowledgements](https://www.rabbitmq.com/docs/confirms), the [Kafka consumer contract](https://kafka.apache.org/40/javadoc/org/apache/kafka/clients/consumer/KafkaConsumer.html) and [selective recovery](#sec-13-9).

#### What to measure while recovering

Count distinct eligible intents $N$ in a closed cohort. Classify them once at the cutoff as verified correct $G$, known incorrect or lost $F$, or unresolved $U$. Check $N=G+F+U$. Count delivery attempts $A$ separately. Duplicate effects violate the business rule even if the first effect was correct. Preserve the raw effect count and classify that intent as incorrect.

Suppose 1,000 intents caused 1,240 attempts. You verify 940 correct, 10 incorrect and 50 unknown. Attempts per intent are 1.24. The verified success fraction is 94%. With complete eligibility and mutually exclusive outcomes, the true fraction already successful at the cutoff lies between 94% and 99%. Later repair can change current state without changing the historical deadline result. The 240 excess attempts do not establish how many effects were duplicated. Some intents may have received no attempt.

For a recovery drill, retain the original IDs, receipts and deadlines. Report service recovery, backlog clearance and final reconciliation separately. A graph of broker depth or group lag can reach zero while the destination still owes users money.
