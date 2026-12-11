
<a id="sec-21-6"></a>

### 21.6. Connect the experiment to Prometheus and Grafana

Run the fixture from section 21.1. Save the independent probe below as `probe.py`. Roughly once a second it reads the sample paper, checks content and timing, and exposes two counters under the chapter 18 contract for the `synthetic_open` journey. Keep this synthetic traffic separate from the user SLI. The probe sleeps after each call, so it samples less often as the system slows. Predict what it might miss during an outage.

```python
import json, threading, time, urllib.request
from http.server import BaseHTTPRequestHandler, HTTPServer

counts = {"good": 0, "bad": 0}
lock = threading.Lock()

def probe():
    while True:
        start = time.monotonic()
        try:
            with urllib.request.urlopen("http://127.0.0.1:8088/papers/1", timeout=1) as r:
                body = json.load(r)
                ok = r.status == 200 and body == {"id": 1, "title": "DSP"}
        except (OSError, ValueError):
            ok = False
        quality = "good" if ok and time.monotonic() - start < .2 else "bad"
        with lock:
            counts[quality] += 1
        time.sleep(1)

class Metrics(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path != "/metrics":
            self.send_error(404)
            return
        with lock:
            rows = list(counts.items())
        data = "# TYPE tude_sli_events_total counter\n"
        for q, n in rows:
            data += f'tude_sli_events_total{{journey="synthetic_open",quality="{q}"}} {n}\n'
        self.send_response(200)
        self.send_header("Content-Type", "text/plain; version=0.0.4")
        self.end_headers()
        self.wfile.write(data.encode())

threading.Thread(target=probe, daemon=True).start()
HTTPServer(("127.0.0.1", 9108), Metrics).serve_forever()
```

Save `prom.yml` beside the `slo.yml` from chapter 18. Start with an empty data directory to keep series separate. Run each long-lived process in its own terminal in the same network namespace.

```yaml
global:
  scrape_interval: 5s
  evaluation_interval: 1m
rule_files: [slo.yml]
scrape_configs:
  - job_name: tude-probe
    static_configs:
      - targets: ["127.0.0.1:9108"]
```

```bash
python3 fixture.py
python3 probe.py
curl -s http://127.0.0.1:9108/metrics
promtool check config prom.yml
prometheus --config.file=prom.yml --web.listen-address=127.0.0.1:9090 --storage.tsdb.path=./lab-tsdb
```

1. After several scrapes, inspect Targets and query `up{job="tude-probe"}`. A value of 1 means Prometheus could scrape the probe. Next run `sum by (quality) (increase(tude_sli_events_total{journey="synthetic_open"}[1m]))`. Extrapolation to window boundaries can produce fractional counts. Read `/metrics` twice to compare raw integer changes.
2. In Grafana, add a [Prometheus data source](https://grafana.com/docs/grafana/latest/datasources/prometheus/configure/) with a URL reachable from the **Grafana host**, such as `http://127.0.0.1:9090` on the same host and namespace. Test the connection and run both queries in Explore. Create time series panels called “Scrape status” and “Probes by outcome in the last minute”. Add a third panel for `journey:bad_ratio:rate5m{journey="synthetic_open"}`, displaying a fraction as a percentage. Wait for rule evaluation. Select a 15-minute range, match refresh to the scrape cadence, and leave gaps for missing samples.
3. Stop only the fixture for two minutes. Expect `up` to stay at 1 while `bad` grows. Restart it and time how long the short window takes to clear. Now stop only the probe. Failed scrapes drive `up` to 0 while the old ratio may persist briefly. The two failures require different responses.
4. Restart the probe and repeat the high k6 step. Measure the load the probe adds. Compare its time series with the `useful` fraction. One closed-model observation per second represents little of the variation across thousands of calls. Change the title the probe expects so that HTTP 200 with the wrong content counts as bad. A nonexistent URL tests the separate 404 case.
5. Export sanitized dashboard JSON. Annotate the interruption, capture raw query results, and stop the lab processes. In production, also track the last completed probe because its sampling thread can die while the HTTP exporter survives.

The small probe groups all failure reasons together. Extend it with bounded categories such as `connect`, `timeout`, `content`, and `slow`. Record durations in a histogram with a 0.2 s boundary and reconcile the numerator two ways, accounting for content errors and the exact threshold comparison. If using a collector, verify that each observation counts once. For Grafana Cloud, choose an appropriate outbound or private connection. Keep lab ports private and tokens out of code and dashboards.
