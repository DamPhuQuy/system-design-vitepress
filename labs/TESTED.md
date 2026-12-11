# Evidence for this edition

The packaged Linux checks use synthetic records. Expected outcomes are assertions in the exercises. Record versions and raw outputs on your own machine before comparing timings.

| Area | Observed here | Remaining work |
|---|---|---|
| Math and runtime | Recomputed all 30 chapter cases. Ran Python process isolation and Java 21 forced last-seat races, shared lock and publication. A deliberately failed reader assertion now propagates to the process | Other schedules, processes and memory models |
| Messaging | SQLite replay and conflicting payload checks. Local RabbitMQ 4.0.5 routing and redelivery. Local Kafka 4.0.0 manual assignment, gap, replay and separate reader | Automatic rebalances, hard crashes and distributed effects |
| Three-node Kafka | Kafka 4.0.0, JDK 21 and kafka-python 2.2.15. Stopped a leader, checked a new leader and two in-sync replicas. Minimum two admitted the write. Minimum three refused it. Verified both histories after rejoin | Shared host, controlled stop, no continuous load or network partition |
| PostgreSQL | 16.2, 16 MiB shared buffers. Ran both plan modes in opposite orders. The index preserved ordered results. Reversing the prepared query order caused the expected failure | Physical storage pressure, writes under live load and cloud billing |
| Recovery evidence | Five tests, including an optimized Python run checked against persisted state. Missing source, proposed deletion, stale second key and matching but wrong history. A fixed receipt exposes the shared error | Actual independent receipt custody and completeness |
| Recovery | SQLite selective repair, stale preimage rejection, rollback and replay after an ambiguous reply | Managed restore, independent custody and concurrent production writes |
| Optimization | Linux Python 3.12.16, synthetic catalog, 12 pairs. Per-arm summaries in `20-benchmark/sample.json`. Separate profile in `20-benchmark/profile.txt`. Gate unit tests exercise all three decisions | Shared host noise, end-to-end workload, cold startup and update cost |
| Kubernetes | Eight offline tests passed, including real HTTP handler behavior, simulated observation and scoped cleanup cases. The manifest passed standalone schema checks | No Docker engine, kind or kubectl in this environment. Cluster creation, scheduling, routing, rollout and cleanup remain unverified |
| Delivery | The wrong report returned 104. Reversal restored 100. Tampered content, stale approval and wrong revision were rejected. Staging and promotion commands ran locally | Hosted GitHub execution, reviewer enforcement and any external target |
| SRE | Five rehearsal tests and seven budget assertions passed. Prometheus 2.53.3 checked five rules, four rule test groups and the six panel queries for both historical actions | Grafana rendering, paging, escalation and human handoff |
| FDE | Twelve invalid cases preserved state. Replay, withdrawal, read-only verification and the hold decision passed | Real identity verification, customer network, adoption and acceptance |
| Field | Loopback requests, conflicting writes, lost reply, database reopen, isolated restore and site withdrawal ran. Three live Prometheus scrape checks matched SQL-backed outcomes | Real device, model, durable distributed acknowledgement, clock uncertainty, production authorization and UI visibility |

A passed test supports only the boundary exercised. The HTTP service is deliberately loopback-only. The two Prometheus exercises use different metric families. No external credentials or commercial cloud were used.
