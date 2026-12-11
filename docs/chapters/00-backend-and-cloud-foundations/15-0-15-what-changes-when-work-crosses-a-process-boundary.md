
<a id="sec-0-15"></a>

### 0.15. What changes when work crosses a process boundary?

Follow the same boundary through [RabbitMQ delivery](#sec-11-6), [Kafka replay](#sec-11-7) and [the interrupted worker](#sec-11-9).

[Part 0](#sd-0) · [Contents](#contents)

Suppose you move the email sender out of the booking handler. A slow mail provider can no longer hold a database connection during the send. Now the API can report success while no email exists. The design needs a precise meaning for “success,” a place to store unfinished work and a way to detect a stuck sender.

#### Give every fact an owner

| Fact | Authority in this design | What a second copy can tell you |
|---|---|---|
| Who owns seat 1? | Committed booking row | A read replica can answer as of its replay position |
| Can this student read the booking? | Current access policy and relevant membership | A cached decision can outlive revocation |
| Should a confirmation be sent? | Pending event in the booking database | Queue delivery tells a worker to look at the event |
| Has the recipient system recorded it? | Recipient’s durable receipt | A local attempt log proves only that the sender reached the logging step |
| How many users saw a timely answer? | Defined client measurement with known coverage | Server access logs omit users who never reached the server |

The authority is a design choice. Record how a derived copy catches up, how long it may lag, and what happens if you delete it. A disposable cache should be rebuildable. Test that the source can handle the refill rate. A queue containing the only copy of a task has a recovery obligation.

**Stateful and stateless.** A stateless handler can keep temporary data during a call. The next call can go to any healthy copy because the required session and business state live somewhere accessible. An in-memory session breaks that assumption. Sticky routing can hide the problem until a restart. Try alternating two handlers with one login.

#### Separate safety, progress and time

A safety property rules out a bad history. Two simultaneous active owners of one seat violate safety even if a repair runs later. A liveness property requires eventual progress under stated assumptions. “Every pending confirmation eventually gets a final outcome if the worker and provider recover and retries continue fairly” is a liveness claim. “99% within two minutes” adds a measurable timing objective. A system can preserve the seat rule by refusing every write and still be useless.

A local program often knows whether a function returned. Across a network, silence is ambiguous. The receiver may be slow, disconnected, finished or unable to reply. A timeout changes what the caller knows. It does not undo a commit. After the deadline, a caller may abandon the response while the server keeps working. Propagate deadlines where possible and give the user a status lookup.

| Break point | What may be durable | Safe next question |
|---|---|---|
| Before the request reaches the handler | Nothing from this attempt | Can we retry the same intent within budget? |
| After a database write but before commit | Usually no committed change from this transaction | Did any external side effect escape the transaction? |
| During commit or on the reply path | Either outcome may be possible from the caller’s view | What does an authoritative lookup by intent show? |
| After a worker sends but before it records completion | The recipient may already have acted | Can the recipient deduplicate or report its result? |

Use a stable **intent key** for one deliberate action. A fresh attempt ID helps trace each transmission. An event ID identifies a fact downstream. One intent may produce multiple events. One trace may cover only one attempt. Substituting one identifier for all four makes ambiguous failures harder to diagnose.

Scope an intent key by authenticated caller, tenant and operation. Bind it to the relevant request fields. Reject conflicting reuse. Define how simultaneous duplicates wait or receive an in-progress answer. Keep the result at least as long as supported retries can arrive, or enforce a longer-lived business constraint. Recheck permission before exposing an old result.

#### Read replicas and caches can disagree for different reasons

A primary accepts a write at version 42. A replica has applied version 41. A cache holds version 40. The next read can go backwards even though each component behaves as configured. For a confirmation page, return the committed value directly, route the follow-up read to the authority or require a minimum visible version with a bounded fallback. A random delay cannot establish that the replica has caught up.

A cache-aside reader checks the cache, reads storage on a miss, then fills the cache. At 1,000 lookups/s and a 95% hit fraction, a model with one source read per miss predicts 50 source reads/s. A cold cache could send 1,000/s, a twentyfold jump. Background refresh, retries and request coalescing change that estimate.

Try this ordering on paper.

1. A reader misses and reads version 41.
2. A writer commits version 42 and invalidates the key.
3. The first reader finally fills the empty key with version 41.

Invalidating after commit still allowed an old fill. A time to live (TTL) bounds the residence of this fill under ordinary expiration. It does not bound the age of the source when the reader fetched it. For a public description, a short stale interval may be acceptable. For the right to download a private paper, check current permission on the serving path. See [Redis cache-aside](https://redis.io/docs/latest/develop/use-cases/cache-aside/) and [Chapter 10](#sd-10).

#### A queue moves waiting somewhere else

A producer submits work. A broker stores or routes it. A consumer handles it. A publisher confirmation concerns the broker’s acceptance under its configuration. A consumer acknowledgement tells the broker how to treat a delivery. Neither alone establishes a business effect. Check persistence, replication and redelivery settings in the [RabbitMQ acknowledgement guide](https://www.rabbitmq.com/docs/confirms).

A work queue typically assigns a delivery to one competing worker. A retained log lets independent consumer groups track their own positions. Some systems support both uses. When comparing RabbitMQ and Redis Streams, describe the same crash in both. Where is unacknowledged work visible? Who reclaims it? Can retention remove the payload before recovery? What unit preserves ordering? See [Redis Streams](https://redis.io/docs/latest/develop/data-types/streams/) and [Chapter 11](#sd-11).

Acknowledging before the effect risks loss on a crash. Acknowledging after it risks repetition. A consumer can record the event ID and the local effect in one transaction. A remote mail or payment provider lies outside that transaction. Use its idempotency contract or reconcile uncertain outcomes. A local “sent” flag alone leaves a gap on one side of the remote call.

An **outbox** closes a different gap. Write the business change and a pending event in the same database transaction. A relay later publishes or delivers it. If the database rolls back, both disappear. If the relay stops, both survive. If it restarts after sending, the recipient can see a duplicate. [AWS’s transactional outbox guidance](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html) describes this boundary.

**Calculate the delay.** Jobs arrive at 120/s and workers complete 100/s for 90 seconds. With no other entries or exits the backlog grows by 1,800. Once arrivals fall to 70/s, spare capacity is 30/s. Clearing the excess takes about 60 seconds if workers sustain their rate. Dividing by 100 predicts 18 seconds and silently assumes arrivals stop. Track the oldest pending age as well as depth. One repeatedly failing job can grow old in a nearly empty queue. Quarantine persistent failures with a reason, an owner and a controlled replay path.

#### Learn to observe a failure before installing a dashboard

Start with two questions. Did the user get the right result in time? Where did this individual request spend its time? A count across all eligible attempts answers the first only if you record correctness, timing and missing observations. A trace can answer the second for a sampled request. Neither establishes the current seat owner. Query the authoritative record for that.

| Evidence | First useful example | Common blind spot |
|---|---|---|
| Metric | Count outcomes by route template and status class | A request that never reaches this observer |
| Structured log | Operation, outcome, duration, trace ID and error category | Missing or duplicated records during failure |
| Trace | Client span, handler span, SQL span, linked worker activity | Sampling, missing context or an uninstrumented queue |
| Profile | Distribution of stack samples while CPU is busy | A CPU profile alone says little about blocked time |
| Probe | A synthetic user performs a known read from outside | One location and identity cover only one path |

A span records a timed operation with context. Propagate trace context across HTTP and messages. Keep raw IDs out of metric labels because each new label combination can create a time series. Do not collect secrets or raw exam submissions. Bound queues for telemetry export so a slow collector cannot consume all application memory. Monitor export failures and missing data separately.

**Tool roles.** OpenTelemetry (OTel) provides instrumentation APIs, SDKs, conventions and protocols. A Collector can receive, process and export signals. Prometheus can scrape metrics, store series and evaluate rules. Grafana queries configured data sources to display results and can evaluate alerts. Loki and Tempo are possible stores for logs and traces. Start locally with a counter and a structured log. Add tracing when several plausible waits look identical in aggregate. See [OTel signals](https://opentelemetry.io/docs/concepts/signals/), [Prometheus concepts](https://prometheus.io/docs/concepts/metric_types/), [Grafana data sources](https://grafana.com/docs/grafana/latest/datasources/) and [Chapters 15–17](#sd-15).

A service level indicator (SLI) measures an outcome. A service level objective (SLO) sets a target and a window. A service level agreement (SLA) specifies commitments to a customer. Suppose 9,970 of 10,000 eligible actions receive a correct answer within 300 ms. The SLI is 99.7%. A 99.9% target over this exact population permits 10 bad actions. You observed 30. Count each slow failure once. If 500 outcomes are unknown, publish the uncertainty and the policy for missing results. Do not silently remove them. [Chapter 18](#sd-18) develops this into an alert policy.

#### Choose a test that could disprove the claim

| Claim | Smallest useful test | What would still be unknown? |
|---|---|---|
| Price splitting conserves cents | Generate many quantities and check that parts sum to total | Whether the stored columns preserve the result |
| A seat has one owner | Race independent database sessions and inspect committed rows | Behavior during failover |
| Old clients can retry | Replay an old serialized request through the new API | Whether the production gateway also preserves the key |
| A restore works | Start a clean isolated copy and read known records through the app | How long full-size recovery takes |
| The service sustains 200 requests/s | Schedule that arrival rate, count actual starts and useful completions, track latency and backlog | Behavior under another mix, longer run or failed dependency |

A unit test isolates a rule. An integration test crosses a real boundary. A contract test checks what peers agree to exchange. An end-to-end test follows a user path. A benchmark estimates performance under a recorded workload. For each, state the **oracle**, the independent rule or observation that decides whether the result is correct. A second call to the same buggy calculation makes a weak oracle. Continue with [Chapters 19–21](#sd-19).
