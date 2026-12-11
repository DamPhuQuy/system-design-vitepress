
<a id="sec-29-3"></a>

### 29.3. Run the reconciliation experiment

Before reading the generator, predict three cases. What if retries double the number of HTTP requests? What if an entire site stops reporting? What if every status arrives on time but the flag changes meaning at one site?

Save the following as `pilot.py`. It uses Python 3.11+ and an in-memory SQLite database. Each invocation starts fresh. The simulator assigns truth in advance so you can check the arithmetic. It precomputes the independent inspection labels and evaluates the cohort after every deadline has passed. A missing slot remains missing at this cutoff. The generator deliberately derives synthetic flags from those labels to inject known failures. A deployed predictor must never have access to future inspection labels. The simulated scope argument stands in for a verified identity. It supplies no authentication.

```python
import argparse
import sqlite3
from collections import Counter
from contextlib import closing

def require(ok, message):
    if not ok:
        raise ValueError(message)

def load(db, scope, event):
    site, slot, label, received = event
    require(site == scope, "wrong site")
    require(label in (0, 1), "unknown label")
    scheduled = db.execute("SELECT due FROM expected WHERE site=? AND slot=?",
                           (site, slot)).fetchone()
    require(scheduled is not None, "unscheduled")
    require(received >= scheduled[0], "invalid clock")
    with db:
        inserted = db.execute(
            "INSERT INTO observed VALUES(?,?,?,?) ON CONFLICT(site,slot) DO NOTHING",
            event).rowcount
        if not inserted:
            prior = db.execute(
                "SELECT flag FROM observed WHERE site=? AND slot=?",
                (site, slot)).fetchone()[0]
            require(prior == label, "conflicting replay")
    return "new" if inserted else "duplicate"

def measure(db, site):
    rows = db.execute("""
        SELECT e.truth, o.flag, o.first_seen-e.due
        FROM expected e LEFT JOIN observed o USING(site,slot)
        WHERE e.site=?
    """, (site,))
    c = Counter()
    for truth, flag, delay in rows:
        c["expected"] += 1
        c["issues"] += truth
        if delay is None:
            c["missing"] += 1
        elif delay > 60:
            c["late"] += 1
        else:
            c["timely"] += 1
            c["alerts"] += flag
            c["useful"] += truth * flag
    return c

def ratio(n, d):
    return "undefined" if d == 0 else f"{n}/{d} = {n/d:.1%}"

def report(site, c):
    print(site, "timely", ratio(c["timely"], c["expected"]),
          "late", c["late"], "missing", c["missing"],
          "precision", ratio(c["useful"], c["alerts"]),
          "workflow recall", ratio(c["useful"], c["issues"]))

def run(db, mode):
    db.executescript("""
        CREATE TABLE expected(site TEXT, slot INTEGER, due INTEGER, truth INTEGER,
                              PRIMARY KEY(site,slot));
        CREATE TABLE observed(site TEXT, slot INTEGER, flag INTEGER, first_seen INTEGER,
                              PRIMARY KEY(site,slot));
    """)
    events = []
    for site in ("A", "B"):
        for i in range(100):
            due = 120*i
            issue = int(i % 10 == 0)
            flag = issue if mode != "drift" or site == "A" else int(i % 10 == 1)
            db.execute("INSERT INTO expected VALUES(?,?,?,?)", (site, i, due, issue))
            delay = 10
            if mode == "link" and site == "B":
                if 30 <= i < 35:
                    continue
                if 10 <= i < 30:
                    delay += (30-i)*120
            events.append((site, i, flag, due+delay))
            if i % 5 == 0:
                events.append((site, i, flag, due+delay+1))
    db.commit()
    counts = Counter()
    for event in sorted(events, key=lambda e: e[3]):
        counts[load(db, event[0], event)] += 1
    print(mode, dict(counts))
    totals = Counter()
    for site in ("A", "B"):
        c = measure(db, site)
        report(site, c)
        totals.update(c)
    report("fleet", totals)
    require(totals["expected"] == 200, "lost denominator")
    require(counts["new"] == totals["timely"] + totals["late"], "count mismatch")
    expected = {"normal": (200, 0, 0, 20), "link": (175, 20, 5, 17),
                "drift": (200, 0, 0, 10)}
    actual = tuple(totals[k] for k in ("timely","late","missing","useful"))
    require(actual == expected[mode], "unexpected outcomes")
    before = list(db.execute("SELECT * FROM observed ORDER BY site,slot"))
    for scope, event, reason in [
        ("B", ("A", 0, 1, 12), "wrong site"),
        ("A", ("A", 0, 0, 12), "conflicting replay"),
        ("A", ("A", 100, 1, 13000), "unscheduled"),
        ("A", ("A", 2, 1, 1), "invalid clock"),
        ("A", ("A", 3, 3, 370), "unknown label")]:
        try:
            load(db, scope, event)
        except ValueError as exc:
            require(str(exc) == reason, "wrong rejection")
        else:
            raise AssertionError(reason)
    require(before == list(db.execute("SELECT * FROM observed ORDER BY site,slot")),
            "bad request changed state")
    print("five rejection checks passed")

if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("mode", choices=("normal","link","drift"))
    with closing(sqlite3.connect(":memory:")) as db:
        run(db, p.parse_args().mode)
```

```sh
python3 pilot.py normal
python3 pilot.py link
python3 pilot.py drift
```

Before comparing answers, record the busiest site, which actions the user could take on time, which records the system rejected and whether you would expand the pilot. Both sites have the same scheduled volume. If you interpret “busiest” as attempts handled, define the point where you count them and add a per-site counter. The printed attempt totals combine both sites.

#### Reconcile the output

| Run | Site B timely | Late / missing at B | Timely precision at B | Workflow recall at B |
|---|---:|---:|---:|---:|
| Normal | 100/100 | 0 / 0 | 10/10 | 10/10 |
| Link | 75/100 | 20 / 5 | 7/7 | 7/10 |
| Drift | 100/100 | 0 / 0 | 0/10 | 0/10 |

The link run accepts 195 distinct results and recognizes 39 repeat attempts. Counting each handled attempt as success would hide 25 missed deadlines. The fleet timely result is 175/200. At site B a 95% target permits five misses in these 100 slots. The 25 misses consume five times that illustrative allowance. Site A remains healthy.

Precision stays perfect in the link case because it considers only flags delivered in time. Three actual issues at B received no timely flag. The drift case is more deceptive. The number of flags looks normal and every result arrives on time. Yet the ten flagged slots at B are the wrong ten. The fixture injects a changed relationship between flags and truth. In a real incident this pattern alone cannot distinguish a mapping bug, model drift, faulty labels or a clock join error.

The script also rejects five malformed or unauthorized cases and verifies unchanged stored observations. It processes events serially in receipt order. The first successful insert therefore records the earliest receipt in this model. Multiple writers, delayed publication, restart, hostile inputs and real authentication need separate tests. Compare the production design against the races in [Chapter 19](#sd-19).
