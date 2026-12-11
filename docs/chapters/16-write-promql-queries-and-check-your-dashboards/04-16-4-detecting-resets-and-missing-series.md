
<a id="sec-16-4"></a>

### 16.4. Detecting resets and missing series

A restarts just after minute two. B grows steadily enough to hide the drop in the raw sum.

| Series | 0 | 1 | 2 | 3 | 4 |
|---|---:|---:|---:|---:|---:|
| A | 0 | 10 | 20 | 5 | 15 |
| B | 0 | 30 | 60 | 90 | 120 |
| Raw sum | 0 | 40 | 80 | 95 | 135 |

Across four intervals, the observable increase after correcting the reset is $10+10+5+10=35$ for A and 120 for B. Summing first gives just 135, missing 20. If A actually reached 23 before resetting between scrapes, even the corrected result misses three events. Use a durable ledger for exact reconciliation.

Save `reset.test.yml` and run `promtool test rules reset.test.yml`. At minute four, the five-minute window includes minute zero. Both counters start at zero, limiting backward extrapolation to that point. Use `increase` to check the corrected count. For the same window, `rate` divides by **300 seconds**, although the four observed intervals span 240 seconds. Check coverage at startup.

```yaml
evaluation_interval: 1m
tests:
  - interval: 1m
    input_series:
      - series: 'op_total{instance="A"}'
        values: '0 10 20 5 15'
      - series: 'op_total{instance="B"}'
        values: '0 30 60 90 120'
    promql_expr_test:
      - expr: sum(increase(op_total[5m]))
        eval_time: 4m
        exp_samples:
          - labels: '{}'
            value: 155
      - expr: round(sum(rate(op_total[5m])) * 300)
        eval_time: 4m
        exp_samples:
          - labels: '{}'
            value: 155
      - expr: sum(resets(op_total[5m]))
        eval_time: 4m
        exp_samples:
          - labels: '{}'
            value: 1
      - expr: absent_over_time(op_total{instance="C"}[5m])
        eval_time: 4m
        exp_samples:
          - labels: '{instance="C"}'
            value: 1
```

Replace B with `0 0 0 0 0`. You now observe B at a rate of zero. Delete B entirely and the combined increase is still 35. To tell the cases apart, check whether B should exist and whether it has fresh samples. For each important panel, distinguish zero, an undefined value and an absent series.
