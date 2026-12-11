"""Reproduce a lost acknowledgement with real disposable loopback brokers."""
import argparse
import json
import os
import sqlite3
import tempfile
import time
import uuid
from contextlib import closing
from pathlib import Path


def require(ok, why):
    if not ok:
        raise AssertionError(why)


class Ledger:
    """An inbox and its business effect share one local transaction."""
    def __init__(self, path):
        self.path = path
        with closing(sqlite3.connect(path)) as c:
            c.executescript("""
                CREATE TABLE inbox(event TEXT PRIMARY KEY, amount INTEGER NOT NULL);
                CREATE TABLE credit(event TEXT, amount INTEGER NOT NULL);
            """)

    def apply(self, payload):
        e = json.loads(payload)
        key, amount = e["event"], e["amount"]
        with closing(sqlite3.connect(self.path)) as c, c:
            new = c.execute("INSERT INTO inbox VALUES(?,?) ON CONFLICT(event) DO NOTHING",
                            (key, amount)).rowcount
            if new:
                c.execute("INSERT INTO credit VALUES(?,?)", (key, amount))
            else:
                old = c.execute("SELECT amount FROM inbox WHERE event=?", (key,)).fetchone()
                if old != (amount,):
                    raise ValueError("conflicting payload")
        print("committed" if new else "replay suppressed", key)
        return new

    def rows(self):
        with closing(sqlite3.connect(self.path)) as c:
            return c.execute("SELECT event, amount FROM credit ORDER BY event").fetchall()


def event(key, amount):
    return json.dumps(dict(event=key, amount=amount)).encode()


def local(db):
    require(db.apply(event("one", 5)), "first")
    require(not db.apply(event("one", 5)), "retry")
    try:
        db.apply(event("one", 9))
    except ValueError as exc:
        require(str(exc) == "conflicting payload", "unexpected rejection")
    else:
        raise AssertionError("conflicting reuse accepted")
    require(db.rows() == [("one", 5)], "wrong effects")
    print("Local ledger only. No broker contacted.")


def rabbit(db, port, name):
    import pika
    credentials = pika.PlainCredentials(os.getenv("LAB_RABBIT_USER","guest"),
                                        os.getenv("LAB_RABBIT_PASSWORD","guest"))
    conn = pika.BlockingConnection(pika.ConnectionParameters(
        "127.0.0.1", port, credentials=credentials, socket_timeout=5,
        blocked_connection_timeout=10, heartbeat=30))
    admin = conn.channel()
    created = False
    try:
        # Random name in a dedicated disposable node. One-node quorum has no redundancy.
        admin.queue_declare(queue=name, durable=True, arguments={"x-queue-type":"quorum"})
        created = True
        admin.confirm_delivery()
        props = pika.BasicProperties(delivery_mode=2, message_id="one")
        try:
            admin.basic_publish("", name+".unbound", event("one", 5), props, mandatory=True)
        except pika.exceptions.UnroutableError:
            print("mandatory unroutable publish returned")
        else:
            raise AssertionError("missing route did not return")
        admin.basic_publish("", name, event("one", 5), props, mandatory=True)
        print("routed publication confirmed")

        def receive(channel):
            end = time.monotonic() + 12
            while time.monotonic() < end:
                method, _, payload = channel.basic_get(name, auto_ack=False)
                if method:
                    return method, payload
                conn.sleep(.05)
            raise TimeoutError("no delivery")

        first = conn.channel()
        method, payload = receive(first)
        require(db.apply(payload), "expected a new effect")
        first.close()  # No ack. Closing this channel makes its delivery eligible again.
        second = conn.channel()
        method, payload = receive(second)
        require(method.redelivered, "expected redelivery")
        require(not db.apply(payload), "duplicate applied")
        second.basic_ack(method.delivery_tag)
        # Same-channel RPC follows the asynchronous acknowledgement.
        state = second.queue_declare(queue=name, passive=True).method
        require(state.message_count == 0, "ready messages remain")
        second.close()
        require(db.rows() == [("one", 5)], "wrong ledger")
        print("redelivery observed, ready=0, ledger",db.rows())
    finally:
        try:
            if created and conn.is_open:
                conn.channel().queue_delete(queue=name)
        finally:
            if conn.is_open:
                conn.close()


def kafka(db, port, name):
    from kafka import KafkaConsumer, KafkaProducer, TopicPartition
    from kafka.admin import KafkaAdminClient, NewTopic
    from kafka.structs import OffsetAndMetadata
    host = "127.0.0.1:"+str(port)
    admin = KafkaAdminClient(bootstrap_servers=host, request_timeout_ms=20000)
    tp = TopicPartition(name, 0)
    group = name+"-worker"
    created = False

    def open_consumer(group_id):
        c = KafkaConsumer(bootstrap_servers=host, group_id=group_id,
                          enable_auto_commit=False, auto_offset_reset="earliest",
                          allow_auto_create_topics=False)
        c.assign([tp])
        return c

    def take(c, count):
        records = []
        until = time.monotonic()+20
        while len(records)<count and time.monotonic()<until:
            records.extend(c.poll(timeout_ms=500,max_records=count-len(records)).get(tp, []))
        require(len(records)==count,"expected records did not arrive")
        return records

    def checkpoint(c, n):
        c.commit(offsets={tp:OffsetAndMetadata(n,"",-1)})
        require(c.committed(tp)==n,"group checkpoint differs")

    try:
        admin.create_topics([NewTopic(name,num_partitions=1,replication_factor=1)])
        created = True
        with closing(KafkaProducer(bootstrap_servers=host,acks="all")) as writer:
            for key,amount in [("one",5),("two",7)]:
                writer.send(name,event(key,amount),partition=0).get(timeout=20)
        with closing(open_consumer(group)) as first:
            a,b = take(first,2)
            require((a.offset,b.offset)==(0,1),"need empty ordinary topic")
            checkpoint(first, a.offset)
            require(db.apply(b.value),"second event must be new")
            print("offset 1 finished first. Position", first.position(tp),
                  "committed next offset", first.committed(tp))
            # Simulated stop. Never advance past the unfinished offset 0.
        with closing(open_consumer(group)) as second:
            a,b = take(second,2)
            require((a.offset,b.offset)==(0,1),"expected both offsets after restart")
            require(db.apply(a.value),"unfinished event missing")
            require(not db.apply(b.value),"duplicate applied")
            checkpoint(second,b.offset+1)
            print("committed next offset",second.committed(tp))
        with closing(open_consumer(group)) as same:
            require(same.committed(tp)==2,"checkpoint lost")
            require(same.position(tp)==2,"unexpected restart position")
        with closing(open_consumer(name+"-audit")) as reader:
            require([r.offset for r in take(reader,2)]==[0,1],"second group could not replay")
        require(db.rows()==[("one",5),("two",7)],"wrong effects")
        print("independent group read both records. Ledger",db.rows())
    finally:
        try:
            if created:
                admin.delete_topics([name])
        finally:
            admin.close()


if __name__ == "__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("mode",choices=["ledger","rabbit","kafka"])
    p.add_argument("--port",type=int)
    p.add_argument("--out",type=Path,help="New directory for the SQLite evidence")
    args=p.parse_args()
    with tempfile.TemporaryDirectory() as tmp:
        folder=Path(tmp)
        if args.out:
            args.out.mkdir(mode=0o700,parents=True,exist_ok=False)
            folder=args.out
        db=Ledger(folder/"ledger.db")
        name="sd_review_"+uuid.uuid4().hex
        if args.mode=="ledger":
            local(db)
        else:
            print("Disposable resource",name,flush=True)
            if args.mode=="rabbit":
                rabbit(db,args.port or 5672,name)
            else:
                kafka(db,args.port or 9092,name)
