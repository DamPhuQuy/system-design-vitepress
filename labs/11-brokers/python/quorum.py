"""Disposable local Kafka 4.0 KRaft experiment. See QUORUM.md."""
import argparse
import base64
import os
from pathlib import Path
import socket
import subprocess as sp
import tempfile
import time
import uuid

from kafka import KafkaConsumer, KafkaProducer, TopicPartition
from kafka.admin import KafkaAdminClient, NewTopic
from kafka.errors import KafkaError, NotEnoughReplicasError


def uid():
    return base64.urlsafe_b64encode(uuid.uuid4().bytes).decode().rstrip("=")


def ports():
    sockets = []
    try:
        for _ in range(6):
            s = socket.socket()
            sockets.append(s)
            s.bind(("127.0.0.1", 0))
        return [s.getsockname()[1] for s in sockets]
    finally:
        for s in sockets:
            s.close()


def wait(check, name):
    end = time.monotonic() + 90
    last = None
    while time.monotonic() < end:
        try:
            last = check()
            if last:
                return last
        except KafkaError as exc:
            last = exc
        time.sleep(.5)
    raise RuntimeError(f"{name} did not converge: {last!r}")


def stop(p):
    if p.poll() is None:
        p.terminate()
        try:
            p.wait(30)
        except sp.TimeoutExpired:
            p.kill()
            p.wait()


def run(home, root):
    allocated = ports()
    bp, cp = allocated[:3], allocated[3:]
    ids = range(3)
    brokers = [f"127.0.0.1:{p}" for p in bp]
    controllers = [f"127.0.0.1:{p}" for p in cp]
    initial = ",".join(f"{i}@{controllers[i]}:{uid()}" for i in ids)
    cluster = uid()
    nodes = {}
    env = dict(os.environ, KAFKA_HEAP_OPTS="-Xms128m -Xmx384m -XX:ActiveProcessorCount=2")
    for key in ("JMX_PORT", "KAFKA_OPTS", "KAFKA_JMX_OPTS"):
        env.pop(key, None)

    def launch(i):
        with (root / f"node{i}.log").open("ab") as log:
            nodes[i] = sp.Popen([home/"bin/kafka-server-start.sh", root/f"{i}.properties"],
                                stdout=log, stderr=sp.STDOUT, cwd=root,
                                env=dict(env, LOG_DIR=str(root/f"log{i}")))

    def connect():
        a = KafkaAdminClient(bootstrap_servers=brokers, request_timeout_ms=7000,
                             api_version_auto_timeout_ms=3500)
        try:
            info = a.describe_cluster()
            if info["cluster_id"] != cluster:
                raise RuntimeError("Unexpected cluster identity")
            if {b["node_id"] for b in info["brokers"]} == set(ids):
                return a
        except Exception:
            a.close()
            raise
        a.close()

    admin = None
    try:
        for i in ids:
            conf = root/f"{i}.properties"
            conf.write_text(f"""process.roles=broker,controller
node.id={i}
controller.quorum.bootstrap.servers={','.join(controllers)}
listeners=PLAINTEXT://{brokers[i]},CONTROLLER://{controllers[i]}
advertised.listeners=PLAINTEXT://{brokers[i]}
controller.listener.names=CONTROLLER
inter.broker.listener.name=PLAINTEXT
listener.security.protocol.map=PLAINTEXT:PLAINTEXT,CONTROLLER:PLAINTEXT
log.dirs={root}/data{i}
auto.create.topics.enable=false
unclean.leader.election.enable=false
""")
            sp.run([home/"bin/kafka-storage.sh", "format", "-t", cluster, "-c", conf,
                    "--initial-controllers", initial], check=True, timeout=60, cwd=root,
                   env=dict(env, LOG_DIR=str(root/f"log{i}")))
        for i in ids:
            launch(i)
        admin = wait(connect, "three registered brokers")
        topics = ["two", "three"]
        admin.create_topics([NewTopic(t, 1, 3, topic_configs={"min.insync.replicas": str(n)})
                             for t, n in zip(topics, (2, 3))])

        def state(expected):
            def observe():
                result = {}
                for t in admin.describe_topics(topics):
                    if not t["partitions"]:
                        return None
                    p = t["partitions"][0]
                    if p["leader"] not in expected or set(p["isr"]) != expected:
                        return None
                    result[t["topic"]] = (p["leader"], sorted(p["isr"]))
                return result if set(result) == set(topics) else None
            result = wait(observe, f"leaders and ISR {expected}")
            print("leader, ISR:", result, flush=True)
            return result

        def write(topic, value):
            producer = KafkaProducer(bootstrap_servers=brokers, acks="all", retries=0,
                                     enable_idempotence=False, max_block_ms=15000)
            try:
                m = producer.send(topic, value.encode()).get(timeout=20)
                print("ack", topic, value, m.offset, flush=True)
            finally:
                producer.close(timeout=5)

        victim = state(set(ids))["two"][0]
        for t in topics:
            write(t, "before")
        print("Stopping leader of two:", victim, flush=True)
        stop(nodes[victim])
        state(set(ids)-{victim})
        write("two", "during")
        try:
            write("three", "during")
        except NotEnoughReplicasError:
            print("Expected NotEnoughReplicasError on three", flush=True)
        else:
            raise AssertionError("The stricter topic unexpectedly accepted the write")
        launch(victim)
        state(set(ids))
        for t in topics:
            write(t, "after")
            c = KafkaConsumer(bootstrap_servers=brokers, group_id=None, enable_auto_commit=False)
            try:
                tp = TopicPartition(t, 0)
                c.assign([tp])
                c.seek_to_beginning(tp)
                end = c.end_offsets([tp])[tp]
                seen = []
                def read():
                    for r in c.poll(timeout_ms=1000).get(tp, []):
                        seen.append(r.value.decode())
                    return c.position(tp) >= end
                wait(read, "read to end")
                expected = ["before", "after"] if t == "three" else ["before", "during", "after"]
                if seen != expected:
                    raise AssertionError((t, seen, expected))
                print("verified", t, seen)
            finally:
                c.close()
    finally:
        if admin is not None:
            admin.close()
        for p in nodes.values():
            stop(p)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("kafka_home", type=Path)
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix="kafka-lab-") as temp:
        root = Path(temp)
        try:
            run(args.kafka_home.resolve(), root)
        except Exception:
            for path in root.glob("node*.log"):
                print(path.name, path.read_text(errors="replace")[-1000:])
            raise
    print("PASS: verified both policies after one broker stopped and rejoined")

