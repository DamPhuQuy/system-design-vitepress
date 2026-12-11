
<a id="sec-0-16"></a>

### 0.16. Lab. Lose a reply after commit

[Part 0](#sd-0) · [Contents](#contents)

Run this before studying distributed protocols. You need Python 3.11+ with SQLite and a free local loopback port. The program picks a port, creates two temporary database files, runs two experiments and cleans up. No external service receives a message. Save it as `seat.py` and run `python3 seat.py` without optimization.

Predict the state at each numbered step. Write down what the client knows separately from what the database contains.

1. Ada sends a valid request. The handler commits and closes the connection without sending a response.
2. Ada retries with the same key. Ben also uses that key under his own identity.
3. The worker inserts a receipt in a separate database. It stops before marking the pending event complete.
4. The worker runs again.
5. A fresh experiment gives Ada and Ben the same empty seat to compete for.

The seat table permits only slot 1. The result table remembers an outcome per actor and token. The pending table carries the one possible event. The recipient’s inbox has its own unique key. These constraints are the reason the assertions can hold. Read the SQL first.

```python
import http.client, json, sqlite3, tempfile, threading, time
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

def connect(path):
    return sqlite3.connect(path, timeout=5, isolation_level=None)

def setup():
    with closing(connect(db)) as c:
        c.executescript("""
        CREATE TABLE seat(slot INTEGER PRIMARY KEY CHECK(slot=1), owner TEXT NOT NULL);
        CREATE TABLE result(actor TEXT, token TEXT, status INTEGER,
                            PRIMARY KEY(actor,token));
        CREATE TABLE pending(id TEXT PRIMARY KEY, actor TEXT, done INTEGER DEFAULT 0);
        """)
    with closing(connect(sink)) as c:
        c.execute("CREATE TABLE inbox(id TEXT PRIMARY KEY, actor TEXT NOT NULL)")

def reserve(actor, token):
    with closing(connect(db)) as c:
        c.execute("BEGIN IMMEDIATE")
        old = c.execute("SELECT status FROM result WHERE actor=? AND token=?",
                        (actor, token)).fetchone()
        if old:
            status = old[0]
        else:
            won = c.execute("INSERT INTO seat VALUES(1,?) ON CONFLICT(slot) DO NOTHING",
                            (actor,)).rowcount
            status = 201 if won else 409
            if won:
                c.execute("INSERT INTO pending(id,actor) VALUES('event-1',?)", (actor,))
            c.execute("INSERT INTO result VALUES(?,?,?)", (actor, token, status))
        c.execute("COMMIT")
        return status

class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        if self.path != "/seat":
            return self.send_error(404)
        actor, token = self.headers.get("Lab-Actor"), self.headers.get("Lab-Key")
        if not actor or not token:
            return self.send_error(400)
        status = reserve(actor, token)
        if self.headers.get("Lab-Drop") == "yes":
            self.close_connection = True
            return
        self.send_response(status)
        self.end_headers()

    def log_message(self, *args):
        pass

def post(actor, token, drop="no"):
    start = time.perf_counter_ns()
    with closing(http.client.HTTPConnection("127.0.0.1", port, timeout=10)) as c:
        c.request("POST", "/seat", headers={"Lab-Actor": actor, "Lab-Key": token,
                                            "Lab-Drop": drop})
        try:
            reply = c.getresponse()
            reply.read()
            outcome = reply.status
        except http.client.RemoteDisconnected:
            outcome = "unknown"
    print(actor, token, outcome, (time.perf_counter_ns()-start)//1000, "us")
    return outcome

def deliver(stop_early=False):
    with closing(connect(db)) as c:
        row = c.execute("SELECT id,actor FROM pending WHERE done=0 LIMIT 1").fetchone()
        if not row:
            return
        with closing(connect(sink)) as target:
            target.execute("INSERT INTO inbox VALUES(?,?) ON CONFLICT(id) DO NOTHING", row)
        if stop_early:
            return
        c.execute("UPDATE pending SET done=1 WHERE id=?", (row[0],))

def rows(path, sql):
    with closing(connect(path)) as c:
        return c.execute(sql).fetchall()

def exercise(race):
    global db, sink, port
    with tempfile.TemporaryDirectory() as d:
        db, sink = Path(d)/"book.db", Path(d)/"mail.db"
        setup()
        with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
            port = server.server_port
            thread = threading.Thread(target=server.serve_forever)
            thread.start()
            try:
                assert post("Ada", "") == 400
                if race:
                    with ThreadPoolExecutor(2) as pool:
                        a = pool.submit(post, "Ada", "k")
                        b = pool.submit(post, "Ben", "k")
                        assert sorted([a.result(), b.result()]) == [201, 409]
                else:
                    assert post("Ada", "k", "yes") == "unknown"
                    assert post("Ada", "k") == 201
                    assert post("Ben", "k") == 409
                owners = rows(db, "SELECT owner FROM seat")
                assert len(owners) == 1
                assert rows(db, "SELECT status FROM result ORDER BY status") == [(201,), (409,)]
                deliver(stop_early=True)
                assert rows(db, "SELECT done FROM pending") == [(0,)]
                assert rows(sink, "SELECT actor FROM inbox") == owners
                deliver()
                assert rows(db, "SELECT done FROM pending") == [(1,)]
                assert rows(sink, "SELECT actor FROM inbox") == owners
                print(json.dumps({"owner": owners[0][0], "inbox": 1, "done": 1}))
            finally:
                server.shutdown()
                thread.join()

if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Run without -O so the experiment executes every assertion")
    exercise(False)
    exercise(True)
```

#### Read the evidence

The empty token should get 400. In the first run, look for `unknown`, then 201 and 409. The second 201 replays the stored success. Count rows before inferring how many bookings exist. In the concurrent run either actor can win. The assertions require exactly one success, one conflict and one matching receipt. The printed microseconds include client overhead. A handful of local calls cannot establish a latency percentile or production capacity.

| Cut in the first run | Seat | Result records | Pending | Inbox |
|---|---|---|---|---|
| Immediately after the lost reply | Ada | Ada 201 | 1 outstanding | Empty |
| After both follow-up calls | Ada | Ada 201, Ben 409 | 1 outstanding | Empty |
| After the interrupted delivery | Ada | Unchanged | 1 outstanding | One record |
| After replay | Ada | Unchanged | 1 complete | One record |

`BEGIN IMMEDIATE` obtains the SQLite write transaction before the lookup. Another writer must wait or fail to acquire it. This makes the check and write easy to reason about for this tiny database. A timeout acquiring the lock would need explicit handling in a real service. PostgreSQL can run multiple writers. Use a unique intent constraint, an atomic seat claim and a defined retry strategy for the isolation level you choose. Repeat the two-session exercise in 0.10. See [SQLite isolation](https://www.sqlite.org/isolation.html) and [Python transaction control](https://docs.python.org/3/library/sqlite3.html).

#### Break one guarantee at a time

- Move the lost connection **before** `reserve`. Print the seat rows immediately after the unknown outcome. The client sees the same symptom. This time the database is empty until retry.
- Remove the inbox uniqueness constraint and replace the inbox insert with a plain insert. Replay produces two receipts. Restore both protections. Removing only the conflict clause while keeping uniqueness causes an exception on replay instead.
- Move the completion update before the inbox insert and stop between them. The worker now skips an undelivered event. This is the loss case.
- Add a second course. Predict why the single constant event ID and the two-column result key are insufficient. Allocate an event ID per committed event and bind each intent to the requested course. Test reuse with a different course.
- Add a barrier before the competing requests and repeat the race. Record the outcomes and check the invariant after every run. Scheduling two threads does not force a particular interleaving or prove correctness.

This fixture deliberately trusts a caller header and exposes a fault switch. Keep it on loopback. A deployed application must derive the actor from verified credentials and remove the switch. The inbox insert models a recipient that cooperates in deduplication. An ordinary email send may have no such guarantee. Returning early simulates a specific interruption point. It does not test a power failure, storage durability under hardware faults or crash recovery of the interpreter. Python documents the limits of [http.server](https://docs.python.org/3/library/http.server.html).
