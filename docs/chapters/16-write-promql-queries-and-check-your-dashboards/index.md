
<a id="sd-16"></a>

## 16. Write PromQL queries and check your dashboards

Foundation review · [0.2](#sec-0-2) · [0.15](#sec-0-15)

[Contents](#contents) · [16.1](#sec-16-1) · [16.2](#sec-16-2) · [16.3](#sec-16-3) · [16.4](#sec-16-4) · [Formulas](#sd-25) · [Worked cases](#math-map)

Two replicas report p95 values of 50 ms and 500 ms. Does their mean of 275 ms describe the service? Suppose the first handles 9,990 requests, all in 50 ms, and the second handles ten, all in 500 ms. The combined p95 is 50 ms. Reverse the volumes and it becomes 500 ms. Even a weighted mean of the two percentiles gives the wrong answer. To pool requests, preserve enough of their distribution.
