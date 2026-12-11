# Operate the two-site pilot

Read Chapter 29 for the customer agreement. Run commands from the extracted archive root. Use Python 3.11+ with SQLite. The HTTP service listens on loopback. Keep it there. It is a teaching fixture with synthetic data, shared site secrets, no TLS, no rate limit and no real identities.

## Rehearse the full sequence

```sh
python3 29-field/rehearse.py --out my-field-run
```

Use a fresh directory. Omit `--out` for automatic cleanup. Before opening `decision.json`, inspect the site metrics and the SQLite files. Write a recommendation for each site. The files use invented records. Keep actual customer evidence inside the approved boundary.

| Experiment | What actually runs | What to verify |
|---|---|---|
| Lost reply | The server closes a socket after SQLite commits. The sender reopens a separate disk queue and retries against a reopened service | One row, original timestamp, empty queue after the acknowledgement |
| Concurrency | Two HTTP requests submit different labels for one site and slot | Exactly one insert and one conflict. The winner can vary |
| Scope | A site credential is tried against the other site's read, write and metrics routes | All three requests fail. Independent sites can reuse slot IDs |
| Restore | SQLite backs up the database. One more write succeeds. A separate service opens the restored copy | The backup passes integrity checks and serves three rows. The source holds four. Locate the missing acknowledged result before accepting recovery |
| Pilot | HTTP clients replay the three Chapter 29 populations. The driver compares a roster-based SQL query, HTTP views and metric counts | The link case misses deadlines. The drift case passes delivery and fails usefulness. Both trigger withdrawal of recommendations at B |

The exercise starts and stops server instances inside one Python process. Reopening handles tests persistent state across service instances. It does not simulate sudden host loss. Event time advances through an injected clock. The first insert represents publication. Production systems need a measurement at the actual display and a defined clock-error allowance. The local policy switch hides recommendations on subsequent reads. Previously delivered bytes and in-flight requests are outside that check.

Inspect the missing acknowledgement with this read-only comparison.

```sh
python3 - <<'PY'
import sqlite3
db = sqlite3.connect("file:my-field-run/transport.db?mode=ro", uri=True)
db.execute("ATTACH DATABASE ? AS restored",
           ("file:my-field-run/restored.db?mode=ro",))
print(db.execute("""SELECT site,slot FROM main.observation
                    EXCEPT SELECT site,slot FROM restored.observation""").fetchall())
db.close()
PY
```

## Use the service manually

Start in a fresh directory outside version control. Adjust the script path if necessary. In terminal one run

```sh
python3 29-field/service.py ./local-demo --init --port 18089
```

The command creates a private directory and random site headers. Keep it private. To reopen the same data later, omit `--init`. In terminal two, from the same working directory, use curl with the header file. Run the first request within 60 seconds if you want a timely result. Later slots open every 120 seconds.

```sh
url=http://127.0.0.1:18089
curl -i -H @local-demo/A.header -H 'Content-Type: application/json' \
  -d '{"slot":0,"flag":1,"revision":"v1"}' "$url/A/slots"
curl -i -H @local-demo/A.header "$url/A/slots"
curl -i -H @local-demo/A.header "$url/B/slots"
curl -i -H @local-demo/A.header "$url/A/metrics"
```

Repeat the write unchanged. Change only the flag. Expect 201, then 200, then 409 for these three writes. The cross-site read should return 403. A suggestion of zero means a timely negative decision. A null suggestion can mean pending, late, missing or disabled. Inspect the state and policy. Stop with Ctrl+C. Remove only your disposable directory when finished.

## Verify a live scrape

Install Prometheus separately. With its executable on PATH, run

```sh
python3 29-field/monitor.py link
python3 29-field/monitor.py drift --keep
```

The script starts a local HTTP fixture and a separate Prometheus process, uses temporary credentials, scrapes both sites and checks the result of a live PromQL query. Each invocation creates a fresh dataset with a frozen evaluation clock. The time series represents repeated observations of one completed cohort. It cannot measure ongoing traffic or incident detection latency.

With `--keep`, open the displayed local Prometheus URL, or connect a local Grafana server on the same host network to that URL. A Grafana container's loopback belongs to the container. Do not publish this lab to work around that boundary. In Explore, run

```promql
sum by (site) (field_slots{state="timely"}) / sum by (site) (field_slots)
```

Site B gives 0.75 in the link run and 1.0 in drift. Compare those fractions with independently verified issues in the decision report. The delivery metric cannot detect wrong predictions. The gauge counts only slots whose deadline has passed. A zero denominator yields no meaningful fraction.

Press Enter to stop both processes and discard temporary data. The Chapter 27 dashboard expects a different metric family. Use the query above for this project. Production monitoring should have separate read-only credentials. Here each process uses temporary secrets limited to its local fixture.

## Extend the experiment

Implement a site-side forwarder that retains a batch until the receiving service acknowledges durable storage. Interrupt it after a partial send. Reconcile missing and duplicated records against a separate device ledger. Repeat with a restricted network and a real operator. Keep device, model and operator claims open until you collect that evidence.
