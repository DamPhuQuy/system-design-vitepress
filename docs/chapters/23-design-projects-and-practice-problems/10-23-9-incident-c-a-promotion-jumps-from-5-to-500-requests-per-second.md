
<a id="sec-23-9"></a>

### 23.9. Incident C. A promotion jumps from 5 to 500 requests per second

#### Brief. Stop here before looking at the service

A coupon pays for one month of access. Each code funds exactly one redemption. A campaign launches. Traffic rises a hundredfold. The support team reports two customers with receipts for the same code. The dashboard shows more successful requests, no negative balances and no failed commits. Operations wants more workers. Finance wants to delete duplicate rows.

You own the release decision. What would you pause, preserve and tell customers while the cause is uncertain? Write down three explanations that fit the report. Include one that requires no simultaneous writes. For each, identify evidence that would rule it out. Specify the minimum history you need to reconstruct before touching the records.

Design two controls. Make the service slow while keeping results correct. Then try to produce a wrong result with just two requests and no sustained load. Predict what happens when you change the distribution of coupon IDs but keep the arrival rate constant. Commit your predictions to your notebook before reading on.

#### Field kit

Save the script as `campaign.py` and run `python3 campaign.py` with Python 3.11+ and SQLite. It uses temporary local files, up to 12 worker threads and at most 1,000 jobs per run. Each request has a distinct identity. There are no cancellations or transport retries. The 12 ms delay stands in for work between two operations. Remove it in a follow-up trial.

The generator schedules attempts independently of response time, as in an [open workload](https://grafana.com/docs/k6/latest/using-k6/scenarios/concepts/open-vs-closed/). Two seconds at 5/s schedule 10 attempts. The same duration at 500/s schedules 1,000. In the paired workload, consecutive requests use the same code, then move to a fresh code. The gap inside a pair shrinks from 200 ms to 2 ms. The distinct workload gives every request a fresh code. The last trial uses a [barrier](https://docs.python.org/3/library/threading.html#barrier-objects) to make two operations meet at a known point. It has no rate target.

```python
import sqlite3, tempfile, time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from threading import Barrier

clock = time.perf_counter

def redeem(db, i, hot, gate):
    start = clock()
    code = i // 2 if hot else i
    with closing(sqlite3.connect(db, timeout=5, isolation_level=None)) as c:
        seen, = c.execute("SELECT left_n FROM coupon WHERE id=?", (code,)).fetchone()
        if gate:
            gate.wait(timeout=5)
        time.sleep(.012)  # simulate work outside the write transaction
        c.execute("BEGIN IMMEDIATE")
        if seen:
            c.execute("UPDATE coupon SET left_n=? WHERE id=?", (seen-1, code))
            c.execute("INSERT INTO receipt VALUES (?,?)", (i, code))
            result = "ok"
        else:
            result = "spent"
        c.execute("COMMIT")
    return start, clock(), i, code, result

def run(label, rate, hot=True, workers=12, force=False):
    n = 2 if force else 2*rate
    gate = Barrier(2) if force else None
    with tempfile.TemporaryDirectory() as d:
        db = d + "/lab.db"
        with closing(sqlite3.connect(db)) as c:
            c.executescript("""
              PRAGMA journal_mode=WAL;
              CREATE TABLE coupon(id INTEGER PRIMARY KEY, left_n INTEGER NOT NULL);
              CREATE TABLE receipt(request INTEGER PRIMARY KEY, coupon INTEGER NOT NULL);
            """)
            c.executemany("INSERT INTO coupon VALUES (?,1)", ((i,) for i in range(n)))
            c.commit()
        jobs = []
        with ThreadPoolExecutor(workers) as pool:
            t0 = clock()
            for i in range(n):
                due = t0 if force else t0 + i/rate
                time.sleep(max(0, due-clock()))
                jobs.append((due, clock(), pool.submit(redeem, db, i, hot, gate)))
            rows = [f.result() for _, _, f in jobs]
        with closing(sqlite3.connect(db)) as c:
            receipts = set(c.execute("SELECT request,coupon FROM receipt"))
            bad = c.execute("""
              SELECT c.id,c.left_n,count(r.request)
              FROM coupon c LEFT JOIN receipt r ON r.coupon=c.id
              GROUP BY c.id,c.left_n
              HAVING c.left_n NOT IN (0,1) OR c.left_n+count(r.request)<>1
            """).fetchall()
        # Derive the contract from the offered workload independently of replies.
        expected = {i: (i // 2 if hot else i) for i in range(n)}
        if len(rows) != n or {i for _,_,i,_,_ in rows} != set(expected):
            raise AssertionError("missing, repeated or unexpected reply ID")
        if any(k != expected[i] or status not in {"ok", "spent"}
               for _,_,i,k,status in rows):
            raise AssertionError("wrong coupon or unknown outcome")
        promised = {(i,expected[i]) for _,_,i,_,status in rows if status=="ok"}
        touched = set(expected.values())
        q = sorted(start-due for (due,_,_), (start,*_) in zip(jobs, rows))
        end = max(row[1] for row in rows)
        print(label, Counter(r[-1] for r in rows), "bad codes", len(bad),
              "sample", bad[:1], "reply mismatch", len(promised ^ receipts),
              "unserved codes", len(touched-{k for _,k in receipts}))
        if not force:
            print("offered/started by 2s",
                  sum(t<t0+2 for _,t,_ in jobs), sum(r[0]<t0+2 for r in rows),
                  "max offer lag ms", round(1000*max(t-d for d,t,_ in jobs),2),
                  "p95 start lag ms", round(1000*q[(95*n+99)//100-1],2),
                  "drain beyond 2s ms", round(1000*max(0,end-t0-2),2))
        return len(bad), len(promised ^ receipts), len(touched-{k for _,k in receipts})

run("slow", 5)
run("fast", 500)
run("distinct", 500, hot=False)
run("queued", 500, workers=3, hot=False)
run("pair", 0, force=True)
```

Read the two counts after “offered/started by 2s” as **jobs presented to the executor** and **handlers that began in the window**. Later starts still count toward the final outcome. Start lag includes generator lateness and executor waiting. Compare it with offer lag and time spent draining after the window. If the generator falls behind, report the achieved schedule and any catch-up bursts. Discard a run with an exception until you account for unfinished work.

The oracle opens a fresh connection after all operations finish. Each code began with one credit. Its remaining balance plus its number of receipts must still equal one. Each promised request must match a receipt for the correct code, and every receipt must correspond to a success. The symmetric difference checks both directions. Derive the expected mapping from the offered inputs. To test the oracle, temporarily shift only the paired handler’s code to `(i // 2 + 1) % 500` in the fast trial. A reply and a receipt can agree on the same wrong coupon. The oracle must reject this run even after the race is fixed. Restore the handler afterward. Each requested code should fund someone because every request is eligible. These checks test different promises. Explain which would still pass if the service always rejected every attempt.

**Submit before opening the answer.** Keep the full output, a minimal offending history and a regression test that returns a failing exit status on the old code. Change one decision in the handler. Repeat all five trials. Describe what would happen if two separate application hosts executed your solution. Report any remaining latency problem separately. No universal p95 threshold applies to this local fixture.

[Review incident C after your investigation](#answer-c)
