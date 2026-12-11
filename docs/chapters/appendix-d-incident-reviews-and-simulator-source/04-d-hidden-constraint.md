
<a id="answer-d"></a>

### D. Hidden constraint

#### Why three different causes can produce the same graph

Each task needs about 10 ms inside every acquired resource. A single permit, one active key or one upstream slot therefore limits useful service to roughly 100/s before scheduling overhead. At 160 scheduled arrivals/s a queue grows in all three cases. At 40/s all three may look healthy. Throughput alone does not identify the resource.

When the pool has one permit, almost nobody reaches the inner waits concurrently. When all requests share one key, several hold pool permits while waiting for that key. When the upstream has one slot, different keys can stall at the same outbound boundary. Once workers fill, much of the measured delay appears before a handler even starts. Inspect the earliest constrained requests and the resource each waiting worker already holds.

With two constraints in series, relieving the outer one can expose the inner one. In one local compound run, 21 of 160 requests finished within 50 ms. Restoring the pool alone gave 22. Restoring both the pool and upstream capacity gave 160. The one-request difference is too small to support a performance claim from a single run. The important prediction is that either remaining serial limit can keep capacity below offered load. Repeat and inspect the wait distribution.

A real remedy depends on ownership. Increasing a client pool may overwhelm a database. Splitting a key may break an inventory invariant. Raising remote capacity may be outside your control. Consider bounded admission, shorter critical sections or a product decision to defer work. Validate the original promise under the original workload.

[Return to incident D](#sec-23-10)

#### Simulator source

The random seed selects the constraint set. Actual timings depend on scheduling. The model uses a [monotonic performance counter](https://docs.python.org/3/library/time.html#time.perf_counter) and has no persistent state, network access or external dependencies. It prints CSV to stdout and a short summary to stderr. Classify deadlines using the unrounded total. A request taking 50.0004 ms misses an inclusive 50 ms target even though a three-decimal display shows 50.000. Individual stage durations are rounded for display.

<!-- incident-simulator-source -->

```python
import argparse, csv, math, random, sys, threading, time
from concurrent.futures import ThreadPoolExecutor

p = argparse.ArgumentParser()
p.add_argument("seed", type=int)
p.add_argument("--baseline", action="store_true")
p.add_argument("--compound", action="store_true")
p.add_argument("--trace", action="store_true")
p.add_argument("--reveal", action="store_true")
p.add_argument("--rate", type=int, choices=[40, 160, 320], default=160)
p.add_argument("--change", nargs="+", choices=["pool", "spread", "upstream"], default=[])
a = p.parse_args()
kinds = ["pool", "spread", "upstream"]
faults = set(random.Random(a.seed).sample(kinds, 2 if a.compound else 1))
if a.baseline:
    faults.clear()
if a.reveal:
    print("Original constraints:", sorted(faults))
    sys.exit()
faults.difference_update(a.change)
pool = threading.Semaphore(1 if "pool" in faults else 8)
locks = [threading.Lock() for _ in range(8)]
remote = threading.Semaphore(1 if "upstream" in faults else 8)
clock = time.perf_counter

def request(i, due, submitted):
    key = 0 if "spread" in faults else i % 8
    start = clock()
    with pool:
        acquired = clock()
        with locks[key]:
            held = clock()
            with remote:
                serving = clock()
                time.sleep(.010)
            done = clock()
    stamps = [due, submitted, start, acquired, held, serving, done]
    ms = [round(1000*(y-x), 3) for x,y in zip(stamps, stamps[1:])]
    return [i, 1000*(done-due), key, *ms]

with ThreadPoolExecutor(max_workers=32) as workers:
    t0 = clock() + .03
    jobs = []
    for i in range(160):
        due = t0 + i/a.rate
        time.sleep(max(0, due-clock()))
        jobs.append(workers.submit(request, i, due, clock()))
    rows = [j.result() for j in jobs]
    elapsed = clock()-t0
fields = ["id","total_ms","key","submit_late_ms","executor_ms","pool_ms",
          "key_wait_ms","remote_wait_ms","service_ms"]
out = csv.writer(sys.stdout)
n = len(fields) if a.trace else 2
out.writerow(fields[:n])
out.writerows(row[:n] for row in rows)
times = sorted(row[1] for row in rows)
print("completed", len(times), "within_50ms", sum(x<=50 for x in times),
      "p95_ms", times[math.ceil(.95*len(times))-1],
      "elapsed_s", round(elapsed,3), file=sys.stderr)
```
