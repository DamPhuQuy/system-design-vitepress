
<a id="sec-23-10"></a>

### 23.10. Incident D. Find the bottleneck without seeing the source

The operations team reports that the same endpoint sometimes misses its 50 ms target even though every call completes. Three teams propose different fixes. One wants more connections, one suspects a hot key, and one blames an upstream service. You can run controlled experiments against a local model. The seed selects the hidden condition. Some runs have two constraints.

This exercise tests how you choose evidence. It models waiting with locks, semaphores and timers. The results cannot size a real database or estimate network latency. For actual database and JVM evidence, use incidents A and B.

#### Set up a blind run

Save the book locally as `SystemDesign_EN.md`. From a fresh directory containing the book, use Python 3.11+ to extract the short standard-library simulator from Appendix D. The extraction writes a new file and refuses to overwrite an existing one. If you prefer to inspect all code before running it, have a partner read it and operate the experiment, or read the source and label your first run guided.

```sh
python3 - <<'PY'
from pathlib import Path
book = Path("SystemDesign_EN.md").read_text(encoding="utf-8")
marker = "<!-- " + "incident-simulator-source -->"
body = book.split(marker, 1)[1].split(chr(96)*3+"python\n", 1)[1].split("\n"+chr(96)*3, 1)[0]
with open("incident.py", "x", encoding="utf-8") as dst:
    dst.write(body + "\n")
PY
```

Choose an integer seed. Keep it fixed during one investigation. Use a new output directory or distinct filenames for later runs. Standard output contains CSV. Standard error gives a summary. Save both. Record the interpreter version because random selection can vary across versions.

```sh
seed=7319
python3 incident.py "$seed" --baseline > control.csv 2> control.txt
python3 incident.py "$seed" > incident.csv 2> incident.txt
cat control.txt incident.txt
```

Each run schedules 160 requests, by default at 160/s. A pool of 32 threads executes them and drains after the last scheduled start. Total latency starts at the intended arrival and ends when the modeled service finishes. The reported elapsed interval includes drain. A completed request can still miss its deadline. First compare timely counts, p95 and drain. Estimate drain from the reported elapsed time minus the last scheduled offset, $159/r$ seconds at rate $r$. Plot total latency against request number. Predict what should happen at `--rate 40`. Then try it.

**Stop before tracing.** Write two explanations that fit both runs. Name the measurement that would separate them. A lower rate can hide several distinct bottlenecks. Record why your preferred explanation could be wrong.

#### Request the next observation

Run with `--trace`. Each row now includes the key and disjoint elapsed intervals. Submission lateness measures the generator. Executor delay measures time until a worker starts. The remaining columns cover pool acquisition, waiting for the key, waiting for upstream capacity and service. Small differences from the row total come from rounding. Sum intervals within a request. Adding independent column percentiles does not reconstruct the p95 request.

```sh
python3 incident.py "$seed" --trace > trace.csv 2> trace.txt
python3 - <<'PY'
import csv
with open("trace.csv") as f:
    rows = list(csv.DictReader(f))
for row in sorted(rows, key=lambda r: float(r["total_ms"]), reverse=True)[:3]:
    print(row)
PY
```

Work is nested. A task can hold one resource while waiting for the next. A long executor queue may be a consequence of blocked workers. Compare early and late arrivals, repeated keys and different keys. Draw the acquisition order. State which intervention should move which column.

Choose **one** counterfactual. Append `--change pool` to restore the pool limit, `--change spread` to distribute keys, or `--change upstream` to restore upstream capacity. Keep rate and seed fixed. Run the original again as a reversal. Redistributing keys changes the workload. Treat it as a diagnostic intervention unless the business operation really permits a different key.

#### Submit a decision before revealing the condition

Report the first constrained stage, the largest visible wait, timely completions out of 160, one rejected explanation, and a production measurement that would test the analogy. Identify any ambiguity. Then use `--reveal` with the same seed and mode.

Repeat with a fresh seed and `--compound` on every incident command, including the reveal. Two constraints now coexist. A single intervention may change the wait distribution with little effect on total latency. Predict that redistribution before trying a second intervention. The command accepts two names after `--change`. Preserve the unsuccessful run. It may be the strongest evidence in the report.

For a final transfer test, move one suspected wait into your own backend. Remove the simulator’s labels. Show how you would recover equivalent evidence using pool timing, per-key contention data or an outbound span. Explain what the real system does that the simulator omits, such as cancellation, retries, network errors or separate clocks.

[Compare your explanation after the run](#answer-d)
