
<a id="sec-11-10"></a>

### 11.10. Lab. Why one write succeeds after leader loss and another fails

Suppose all three nodes are healthy and every partition has three in-sync replicas. The producer waits for `acks=all`. If one node stops, does the producer need all three nodes to return before it can write?

Draw two independent decisions. The [KRaft controllers](https://kafka.apache.org/40/operations/kraft/) need a majority for metadata decisions. For a stable voter set of size $n$, that majority is $\lfloor n/2\rfloor+1$. Separately, the leader of each partition evaluates its write policy. In this Kafka 4.0 experiment, with `acks=all`, the minimum in-sync replica count is a floor. With three replicas in sync and a minimum of two, the producer still waits for replication to the in-sync set. The setting does not select the two fastest copies. Check the [producer](https://kafka.apache.org/40/configuration/producer-configs/) and [topic settings](https://kafka.apache.org/40/configuration/topic-level-configs/) for your release, including any changes to replica eligibility.

Run `11-brokers/quorum.py` following `11-brokers/QUORUM.md`. It starts three separate Kafka processes on a single Linux host. Each acts as a broker and a controller. Both topics have one partition and replication factor three. The only intentional policy difference is `min.insync.replicas`. Predict every cell before running it.

| Observed stage | Topic with minimum 2 | Topic with minimum 3 |
|---|---|---|
| All three in sync | Acknowledged `before` | Acknowledged `before` |
| Stop the leader of the first topic. Wait for new leadership and two in sync | Acknowledged `during` | Received `NotEnoughReplicasError` |
| Restart that node and wait for three in sync | Acknowledged `after` | Acknowledged `after` |
| Read the stored records in order | `before, during, after` | `before, after` |

**Interpret the refusal.** Metadata could progress with two of three voters. One partition still lacked enough in-sync copies for this write policy. The lab disables producer retries and idempotence to expose the first response. It checks the exact error and reads both logs afterward. If the connection had timed out, or replication had failed after append, the outcome could be uncertain. Preserve the business ID and reconcile before retrying an external effect.

**Operational decision.** Lowering the minimum can restore admission at the cost of allowing writes with fewer synchronized copies. First inspect the affected partitions, current leader, replica lag, storage health, producer errors and remaining failure domains. Bound upstream retries and keep a durable backlog if the contract permits delayed delivery. Restore the missing replica, observe sustained catch-up, reconcile accepted IDs and reopen gradually. A healthy controller count alone cannot authorize resumption.

**Limit.** The script requests a controlled stop and waits for convergence before the next write. It measures neither the election gap nor uninterrupted availability. A common host failure would remove all three processes. For the next exercise, design a continuous, timestamped producer with stable IDs that separates acknowledged, rejected and unknown writes across a transition. Explain how you would validate each class after recovery.
