# One stopped leader, two write policies

Use a trusted local Linux machine with several GiB free, JDK 21, the extracted Apache Kafka 4.0.0 binary distribution and the Python environment from the sibling README. The version identifies a reproducible fixture. Keep it isolated. The script starts three JVMs with combined broker and controller roles, random loopback ports, plaintext transport and fresh temporary storage. Other local users can reach those listeners. Run on a private development machine. It needs no existing broker or Docker.

From the archive root, substitute the Kafka installation directory. Allow several minutes including shutdown.

```sh
python 11-brokers/quorum.py /path/to/kafka_2.13-4.0.0
```

Before running, predict whether both topics can accept a write after one node leaves. Each topic has one partition, three replicas and `acks=all` at the producer. The topics require two and three in-sync replicas respectively. Automatic producer retries and idempotence are disabled here to expose the first broker response. Revisit that choice for real clients.

1. Read the logged leader and in-sync set for each topic. The script checks the new cluster identity and waits for all replicas before writing.
2. It requests shutdown of the process leading topic `two`. Wait for a replacement leader and the smaller in-sync sets. The script waits for convergence before testing writes. It measures no election downtime.
3. Topic `two` must accept `during`. Topic `three` must return `NotEnoughReplicasError`. A timeout, unrelated error or unexpected acknowledgment fails this test.
4. The node rejoins using its existing log. Both topics must accept `after` once all replicas are in sync. The script reads both histories through their end offsets and checks exactly which values survived.

Only the script's own child processes are stopped. Temporary data disappears on normal exit. If the script is forcibly interrupted, inspect child processes and their configuration paths before cleaning up your own run. Save stdout if you need a record.

**Interpretation.** The metadata quorum can still make progress while one partition policy blocks a write. With `acks=all` the leader waits for the in-sync replicas required by the protocol. The minimum is a floor for admitting that write. A different error after append, or a lost response, can leave an uncertain outcome. Never infer absence from a generic producer failure.

**Limits.** All nodes share one host, clock and storage environment. This is a controlled stop with intact logs. Power loss, packet loss, isolated sites, unclean election and concurrent production during election require different experiments. See [KRaft](https://kafka.apache.org/40/operations/kraft/), [producer options](https://kafka.apache.org/40/configuration/producer-configs/) and [topic settings](https://kafka.apache.org/40/configuration/topic-level-configs/). Check the matching release before changing versions.
