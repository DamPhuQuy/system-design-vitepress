
<a id="sec-21-1"></a>

### 21.1. Run a local experiment

Use Python 3.7 or later and the [k6 CLI](https://grafana.com/docs/k6/latest/set-up/install-k6/). Generate traffic only in an environment you have permission to test. The local catalog endpoint below has four processing slots. Each request occupies one for about 40 ms. Predict saturation before running the test. Slot time alone gives an ideal ceiling of $4/0.04=100$ completions/s. Scheduling, sockets, and host limits can lower it. This teaching server uses a thread per connection so you can inspect the queue. Keep it local.

Save the server as `fixture.py`.

```python
import json, os, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

slots = threading.Semaphore(4)
delay = float(os.getenv("DELAY_MS", "40")) / 1000

class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path != "/papers/1":
            self.send_error(404)
            return
        with slots:
            time.sleep(delay)
            body = json.dumps({"id": 1, "title": "DSP"}).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        try:
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def log_message(self, *args):
        pass

ThreadingHTTPServer(("127.0.0.1", 8088), Handler).serve_forever()
```

Save the load script as `read.js`. Each iteration makes one GET, disables redirects, and checks the body. The thresholds apply to this lab. The `useful` fraction uses elapsed time around the script's call, including connection setup when needed. This wall clock has millisecond resolution and can jump. Use a monotonic timer for precise intervals. The k6 HTTP percentile covers a narrower interval.

```js
import http from 'k6/http'
import { check } from 'k6'
import { Rate } from 'k6/metrics'

const useful = new Rate('useful')
const base = __ENV.BASE || 'http://127.0.0.1:8088'
export const options = {
  scenarios: {
    catalog: {
      executor: 'constant-arrival-rate',
      rate: Number(__ENV.RATE || 20), timeUnit: '1s',
      duration: __ENV.DURATION || '30s',
      preAllocatedVUs: Number(__ENV.VUS || 48),
      gracefulStop: '5s'
    }
  },
  thresholds: {
    dropped_iterations: ['count==0'],
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<200'],
    checks: ['rate>0.99'],
    useful: ['rate>=0.95']
  }
}

export default function () {
  const t = Date.now()
  const r = http.get(base + '/papers/1', {
    timeout: '1s', redirects: 0, tags: { name: 'GET /papers/:id' }
  })
  const elapsed = Date.now() - t
  const ok = check(r, {
    'expected paper': x => {
      if (x.status !== 200) return false
      try {
        const p = x.json()
        return p.id === 1 && p.title === 'DSP'
      } catch (_) { return false }
    }
  })
  useful.add(ok && elapsed < 200)
}
```

Run `python3 fixture.py` in one terminal and the Bash commands below in another. Let old queues drain before comparing independent steps. At high load, a failed threshold and nonzero exit code are expected outcomes. Keep the report.

```bash
RATE=2 DURATION=5s k6 run read.js
RATE=20 DURATION=15s k6 run read.js
RATE=60 DURATION=60s k6 run --summary-trend-stats='avg,p(50),p(95),p(99),max' read.js
RATE=90 DURATION=60s k6 run read.js
RATE=120 DURATION=30s k6 run read.js
RATE=60 DURATION=60s k6 run read.js
```

Stop the fixture with Ctrl+C and restart it with `DELAY_MS=80 python3 fixture.py`. The expected ceiling falls to 50/s. At 60/s the queue should grow by about 10 requests each second until generator limits or timeouts intervene. Track started, dropped, and interrupted iterations, latency, errors, both processes' CPU use, and socket state. Investigate deviations. The fixture defaults to HTTP/1.0, so it frequently sets up new connections. Both processes share a host, which limits what these numbers can predict elsewhere.

In k6, a `check` records an observation and a `threshold` sets a pass condition. `http_req_duration` sums sending, waiting, and receiving. It excludes connection acquisition, DNS, and TLS setup. The expected-response policy determines `http_req_failed`. A body check catches HTTP 200 with the wrong paper. Only iterations that reach the metric call contribute to `useful`. Check sample counts, script errors, and interruptions. To get useful operations/s, divide the count of good outcomes by the relevant duration.

The executor already schedules iteration starts. Adding sleep for pacing consumes virtual user (VU) time. At $r$ iterations/s with mean duration $W$ seconds per iteration, keeping pace requires an average of $rW$ busy VUs. Allow room for slow iterations and inspect `dropped_iterations`. If the generator has spare CPU and network capacity but long server waits exhaust its VUs, adding VUs may overload the server further. If the generator itself saturates, move it to another machine or distribute the load and recalibrate.

Grafana documents the [executor](https://grafana.com/docs/k6/latest/using-k6/scenarios/executors/constant-arrival-rate/), [dropped iterations](https://grafana.com/docs/k6/latest/using-k6/scenarios/concepts/dropped-iterations/), [metric boundaries](https://grafana.com/docs/k6/latest/using-k6/metrics/reference/), and [thresholds](https://grafana.com/docs/k6/latest/using-k6/thresholds/).
