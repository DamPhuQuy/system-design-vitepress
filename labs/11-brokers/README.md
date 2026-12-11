# Crash between a durable effect and a progress marker

Run from the extracted archive root. Read Chapter 11.9 first. Use a disposable single-node broker on your own machine, with no shared traffic or production credentials. The lab creates a randomly named queue or topic and attempts to delete only that resource afterward. Kafka group metadata can outlive the topic. Record the printed name if interrupted. Discard the disposable environment after the experiment.

## Check the ledger without a broker

```sh
python3 11-brokers/replay.py ledger
```

SQLite stores one event identity and its credit in one transaction. Matching replay adds no second credit. Reusing the same identity with a changed amount raises a conflict. No broker participates in this first check.

## Run against actual brokers

The edition was tested with RabbitMQ 4.0.5 and Apache Kafka 4.0.0 in KRaft mode, run directly as single nodes on Linux, with Python 3.12 and the pinned clients. Those versions identify the experiment. Use supported versions appropriate to your own environment and rerun the checks after upgrades. Never expose this plaintext exercise on a public network.

Use a virtual environment. The real tests require only the matching client, or install both as below.

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r 11-brokers/requirements.txt
```

If you already started isolated native nodes, pass the loopback ports with `--port`. RabbitMQ uses the default virtual host and reads `LAB_RABBIT_USER` and `LAB_RABBIT_PASSWORD`. The defaults are the local guest pair. Kafka must advertise a reachable loopback broker, allow topic creation and deletion, and support consumer offset storage on one node. Ensure topic deletion is enabled. Use an environment reserved for this exercise.

Alternatively the following Docker commands illustrate the official [RabbitMQ](https://hub.docker.com/_/rabbitmq) and [Kafka](https://kafka.apache.org/40/getting-started/docker/) images. This launch method was not run for the edition. Check image availability first. Use new containers with no mounted data, keep the same shell and wait for each startup to finish. The random RabbitMQ password is disposable and visible to operators of the local engine. Keep standard ports free. A Kafka client connects to the address returned by broker metadata after bootstrap.

```sh
export LAB_RABBIT_USER=lab
export LAB_RABBIT_PASSWORD="$(python -c 'import secrets; print(secrets.token_hex(16))')"
rabbit_id=$(docker run --rm -d -p 127.0.0.1:5672:5672 \
  -e RABBITMQ_DEFAULT_USER="$LAB_RABBIT_USER" \
  -e RABBITMQ_DEFAULT_PASS="$LAB_RABBIT_PASSWORD" rabbitmq:4.0.5)
docker logs --tail 15 "$rabbit_id"
kafka_id=$(docker run --rm -d -p 127.0.0.1:9092:9092 apache/kafka:4.0.0)
docker logs --tail 15 "$kafka_id"
```

Before running, predict the number of stored credits, repeated deliveries and independent audit reads. Use fresh output directories or omit `--out` to keep no local database.

```sh
python 11-brokers/replay.py rabbit --out my-rabbit
python 11-brokers/replay.py kafka --out my-kafka
```

For RabbitMQ, look for the mandatory return on an unmatched route. The second publish reaches a quorum queue. After committing the effect, the first channel closes without acknowledging. The next channel receives a redelivery and acknowledges it only after checking the durable inbox. This is a controlled channel close, with one message and no competing consumer. Basic.Get pulls one message at a time. Use a push consumer for a prefetch experiment.

For Kafka, offset 1 finishes while offset 0 remains incomplete. The test leaves the group checkpoint at 0 and closes the first consumer. A new consumer using the same group and explicit partition assignment reads both records. It completes the missing effect, suppresses the repeated effect and commits next offset 2. A separate audit group still reads the retained data. No automatic group rebalance is exercised. The two effects commute in this fixture. Processing out of order can itself be incorrect for ordered state transitions.

Check the sink independently.

```sh
python - <<'PY'
import sqlite3
for d in ["my-rabbit","my-kafka"]:
    db=sqlite3.connect("file:"+d+"/ledger.db?mode=ro",uri=True)
    print(d,db.execute("SELECT event,COUNT(*),SUM(amount) FROM credit GROUP BY event").fetchall())
    db.close()
PY
```

Expect one credit of 5 for RabbitMQ. Expect one each of 5 and 7 for Kafka. Neither result proves general exactly-once delivery. Stop the containers you created even if the checks fail. If you used native nodes, stop them using their own lifecycle procedure.

```sh
docker stop "$rabbit_id"
docker stop "$kafka_id"
unset LAB_RABBIT_USER LAB_RABBIT_PASSWORD
deactivate
```

## Change the experiment

In a disposable copy of the script, commit offset 2 after applying only offset 1. The next consumer will have no remaining records in that partition. The two-record assertion should eventually fail. Inspect the retained topic through a fresh audit group before cleanup if you extend the script. Reconcile the missing credit using its stable event identity. Repeat with a paused worker and a retention window shorter than the outage. Specify which authoritative store would now supply the missing work.

For RabbitMQ, acknowledge before writing the credit, then interrupt execution between the two. Use a fresh queue, one consumer and no additional publish. Predict the missing credit before running. Decide which evidence you would need to distinguish lost work from a legitimate cancellation.

## Stop the leader and test the write policy

The optional [three-node experiment](QUORUM.md) runs separate local Kafka processes, checks an accepted and a refused write, rejoins the stopped node and verifies the stored histories.
