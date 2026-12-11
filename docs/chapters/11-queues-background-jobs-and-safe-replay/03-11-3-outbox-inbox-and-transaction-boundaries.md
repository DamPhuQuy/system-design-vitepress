
<a id="sec-11-3"></a>

### 11.3. Outbox, inbox and transaction boundaries

Publishing a video requires a database update and an event. Commit first and a crash can lose the event. Publish first and a consumer may observe a video that never commits. A [transactional outbox](https://microservices.io/patterns/data/transactional-outbox.html) records the intent to publish in the same transaction as the business change.

1. Save the video version and an outbox row with `event_id`, `aggregate_id`, `version`, event type, schema version, minimal payload and timestamp. Commit together.
2. A relay polls unsent rows or reads the database change log through change data capture (CDC). With polling, mark sent after the required confirmation. With CDC, the connector usually records a durable position. Check when it advances, how long the log survives and how to recover a lost position. Track the oldest unpublished change.
3. A relay crash between sending and recording progress can duplicate delivery. Give the consumer inbox a unique `(consumer_name,event_id)` key. Insert with `ON CONFLICT DO NOTHING RETURNING ...`. Only a successful insert permits the corresponding target update, **in the same database transaction**. Roll back both on failure. ACK after commit.
4. Retain deduplication keys for at least the promised replay horizon, including backup recovery and DLQ replay. For outside effects, revisit the email example. The inbox transaction protects only effects inside it.

Multiple workers and retries can reorder completion. For a full state snapshot, apply a newer version and ignore older versions. For a delta such as “add 1,” ignoring v7 just because v8 arrived first loses an effect. Commuting deltas may arrive out of order if intermediate states are acceptable and each event eventually takes effect once. When order matters, follow source order per entity, detect gaps and replay or rebuild. Retain a deletion marker for v9 long enough to prevent a late v8 from recreating the record.

Prefer one local transaction for changes in one database that must succeed together. If a workflow lasts too long to hold a transaction open, especially across services, consider a [saga](https://microservices.io/patterns/data/saga.html). [Garcia-Molina and Salem, SIGMOD 1987](https://doi.org/10.1145/38713.38742) studied long transactions that can be split into smaller ones. Other operations can run between steps.

For example, hold a seat until a deadline, collect payment and confirm. Release the hold on payment failure. A payment arriving after expiry requires a refund or a dispute process. Compensation is a new business action. It can fail, and others may already have seen intermediate states. Preserve history, progress, transaction references, deadlines, retry rules and a path for reconciliation.
