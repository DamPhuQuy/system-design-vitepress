
<a id="sec-16-3"></a>

### 16.3. Reproducing quantile error with fixed data

Save the fixture as `hist.test.yml` and run `promtool test rules hist.test.yml` with a compatible promtool. Each minute adds 1,000 observations distributed as in the table. At minute five the expected result is 0.3 seconds. The test rounds to the nearest millisecond. See the [Prometheus unit test format](https://prometheus.io/docs/prometheus/latest/configuration/unit_testing_rules/).

```yaml
evaluation_interval: 1m
tests:
  - interval: 1m
    input_series:
      - series: 'lat_bucket{le="0.1"}'
        values: '0+800x5'
      - series: 'lat_bucket{le="0.2"}'
        values: '0+930x5'
      - series: 'lat_bucket{le="0.5"}'
        values: '0+990x5'
      - series: 'lat_bucket{le="1"}'
        values: '0+998x5'
      - series: 'lat_bucket{le="+Inf"}'
        values: '0+1000x5'
    promql_expr_test:
      - expr: round(histogram_quantile(0.95, sum by (le) (rate(lat_bucket[5m]))), 0.001)
        eval_time: 5m
        exp_samples:
          - labels: '{}'
            value: 0.3
```

Remove the 0.2 bucket and predict the result before running again. Rank 950 now lies between 800 at 0.1 and 990 at 0.5. The estimate becomes $0.1+0.4(150/190)\approx0.416$ seconds. The original test should fail despite no evidence that any request changed speed.

Add tests for a reset, zero traffic and a missing instance. Run them in CI when editing recording rules. A recording rule stores the result of a recurring query. Preserve numerators, denominators or buckets for groups you expect to combine later.
