
<a id="sec-21-7"></a>

### 21.7. Detect a probe that has stopped measuring

The sampling thread calls the fixture while the HTTP server exposes the latest counts. Scrapes can still succeed after sampling stops. The error ratio may become $0/0$. Displaying that as 0% would make a blind monitor look healthy.

For a single target, inspect these three queries separately.

```promql
up{job="tude-probe"}
```

```promql
sum by (job, instance) (
  increase(tude_sli_events_total{job="tude-probe",journey="synthetic_open"}[2m])
)
```

```promql
absent_over_time(
  tude_sli_events_total{job="tude-probe",journey="synthetic_open"}[2m]
)
```

| Observation after enough time | Next check |
|---|---|
| Scrapes succeed, total rises, bad rises | The probe runs. Inspect connection failures, content, timeouts, and latency |
| Scrapes succeed, total stays flat despite expected calls | The sampling thread may be stuck or dead. Check logs and the last completion time |
| Scrapes fail | Check the exporter, network, and metric format before diagnosing the API |
| No samples remain for the journey | The absence query returns 1. Inspect configuration, target removal, and the monitoring system itself |

When samples remain, `absent_over_time` returns an empty vector. If several targets match the selector, one surviving target can hide a missing one. Compare against an expected inventory by instance. See the [PromQL function reference](https://prometheus.io/docs/prometheus/latest/querying/functions/).

**Exercise.** Add a gauge `tude_probe_last_completed_timestamp_seconds` holding Unix seconds at the last completed call, including failures. Update it under the same lock as the counters. With synchronized clocks, compute age as `time() - tude_probe_last_completed_timestamp_seconds`. Distinguish never run, missing series, and excessive age. The query `timestamp(up)` gives the scrape sample time, which can remain fresh after the sampling thread dies. Exit that thread after ten calls while leaving the exporter alive. Age should increase even with `up` at 1. Choose a threshold that allows for cadence, timeouts, scrape lag, and rule evaluation.

In [urllib.request](https://docs.python.org/3/library/urllib.request.html), `timeout=1` limits relevant blocking network operations. A response arriving in pieces can still exceed one second overall. The library can also follow redirects, which the k6 script disables. The minimal probe catches only some exceptions. Outside the lab, define a redirect policy, cap response size, enforce an end-to-end deadline, supervise the thread, and test protocol errors such as truncated replies. Align those policies and JSON checks before comparing the two rates. The probe compares the entire object while the script checks only two fields.
