### What the additional exercises establish

| Exercise | Evidence collected | Boundary |
|---|---|---|
| [Chapter calculations](#math-map) | Recomputed 30 worked examples and checked edge cases with `00-math/checks.py` | Arithmetic on declared inputs. Check assumptions again on a real workload |
| [Runtime](#process-scope) | Forced both callers past the last-seat check in Java. A shared monitor serialized the decision. A deliberately failed reader assertion now fails the Java process. A separate Python process communicated through a queue | Selected schedules. No proof over all interleavings |
| [Messaging](#sec-11-9) | RabbitMQ 4.0.5 returned an unroutable publication and redelivered an unacknowledged credit. Kafka 4.0.0 replayed two records from checkpoint zero. SQLite suppressed repeat effects | One local node per broker. Controlled interruption, manual Kafka assignment. No replica loss, group rebalance or external payment |
| [Kafka leader change](#sec-11-10) | Stopped the partition leader, checked new leadership, observed both admission outcomes and verified the logs after rejoin | Three processes on one host. No physical network partition, forced crash or continuous load |
| [Query plans](#sec-23-7) | Ran both plan modes in both orders. Before adding the index, tenant 3 discarded 89,968 rows in the observed backward scan. Both tenants retained ordered results after indexing. Reversing the prepared query order triggered the mismatch check | Plan choices depend on data and engine. No cloud IOPS claim |
| [Campaign](#sec-23-9) | The revised check rejected an intentionally shifted coupon even though the response and receipt agreed. Replayed the five local scenarios with both implementations | A finite set of schedules |
| [Recovery](#sec-13-9) | Exercised rollback, changed input, ambiguous acknowledgment and reconciliation in SQLite | Rehearse on the actual storage engine before relying on its isolation, backup or timing |
| [Optimization](#sec-20-6) | Profile, 12 paired trials, output digests and decision tests. The companion preserves per-run summaries | Local synthetic workload. The HTTP staircase is a separate worked example with invented data |

<a id="ops-evidence"></a>

Additional runs in this revision used PostgreSQL 16.2, Kafka 4.0.0 and JDK 21. The local suite and Prometheus checks ran from an extracted copy. Five recovery tests include an optimized Python subprocess and a direct journal check. Nine benchmark decision tests include malformed inputs. A fresh 12-pair run passed both margins. The archived timings remain the earlier worked dataset. The deadline simulator now classifies the unrounded duration before formatting it. For a 50 ms deadline, 50.0004 ms is late even if a display prints 50.000. Earlier evidence below includes exercises that were retained without repeating every environment.

