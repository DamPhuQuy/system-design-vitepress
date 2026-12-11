
<a id="sec-18-4"></a>

### 18.4. Writing and testing a Prometheus rule

Emit a dedicated counter `tude_sli_events_total{journey,quality}` at the chosen boundary. Aim to classify each eligible logical operation once as `good` or `bad`. Initialize both series to zero for the bounded set of journeys. Deduplicate replayable log events before incrementing. Crashes can lose increments, so reconcile periodically against durable records.

This example implements the fast branch for one environment where every journey has a 99.9% SLO. Separate environments and targets in production and add the other pairs as needed. Save `slo.yml`. The rules correct resets per series before summing rates. A $0/0$ division gives NaN and cannot exceed the threshold. Alert separately on missing series.

```yaml
groups:
  - name: tude
    interval: 1m
    rules:
      - record: journey:bad_ratio:rate1h
        expr: |
          sum by (journey) (rate(tude_sli_events_total{quality="bad"}[1h]))
          / sum by (journey) (rate(tude_sli_events_total[1h]))
      - record: journey:bad_ratio:rate5m
        expr: |
          sum by (journey) (rate(tude_sli_events_total{quality="bad"}[5m]))
          / sum by (journey) (rate(tude_sli_events_total[5m]))
      - alert: TudeFastBurn
        expr: |
          (journey:bad_ratio:rate1h > 14.4 * 0.001)
          and on (journey)
          (journey:bad_ratio:rate5m > 14.4 * 0.001)
        labels:
          severity: page
```

Save `test.yml` alongside it. The notation `0+98x65` starts at zero and adds 98 at each of 65 steps. In the second case the service has recovered. The long fraction is still high while the short window is clean.

```yaml
rule_files: [slo.yml]
evaluation_interval: 1m
tests:
  - interval: 1m
    input_series:
      - series: 'tude_sli_events_total{journey="open",quality="good"}'
        values: '0+98x65'
      - series: 'tude_sli_events_total{journey="open",quality="bad"}'
        values: '0+2x65'
    alert_rule_test:
      - eval_time: 60m
        alertname: TudeFastBurn
        exp_alerts:
          - exp_labels: {journey: open, severity: page}
  - interval: 1m
    input_series:
      - series: 'tude_sli_events_total{journey="open",quality="good"}'
        values: '0+98x55 5490+100x9'
      - series: 'tude_sli_events_total{journey="open",quality="bad"}'
        values: '0+2x55 110+0x9'
    alert_rule_test:
      - eval_time: 62m
        alertname: TudeFastBurn
        exp_alerts: []
```

Run `promtool check rules slo.yml` and `promtool test rules test.yml` as described in [rule testing](https://prometheus.io/docs/prometheus/latest/configuration/unit_testing_rules/). Add cases for one instance resetting, all samples disappearing and only one journey failing. Check `up == 0` for discovered but unreachable scrape targets and `absent_over_time(tude_sli_events_total{journey="open"}[10m])` for total absence. Compare actual and expected target lists for partial loss. At startup a rule may evaluate with much less history than its window name implies. Record coverage.

The comparisons filter the vectors. A series below threshold disappears. The operator `and on (journey)` checks for the same journey on both sides and retains the left value. Switching to `> bool` keeps failed comparisons present with value zero. Mere presence can trigger a Prometheus alert. See [alerting rule semantics](https://prometheus.io/docs/prometheus/latest/configuration/alerting_rules/). For regional SLOs, retain region in both aggregations and the matching key. Otherwise a bad long window in region A could match a bad short window in B.

Use rolling rates for prompt detection. Close monthly accounts against durable event counts with a reporting cutoff. Averaging five-minute fractions can weight them incorrectly. Adding five-minute counts evaluated every minute counts overlapping events repeatedly. A periodically sampled counter cannot assign events exactly across a month boundary without event timestamps. Keep operational estimates distinct from contractual reports.

Attach an owner, dashboard, runbook and impact description to production alerts. Use Alertmanager or Grafana Alerting to route and group notifications by service and incident. Suppress duplicates and expire silences. Give each rule one notification owner. Test delivery and recovery messages in a test channel. Monitor a heartbeat externally so the team can detect loss of power to the alerting system.
