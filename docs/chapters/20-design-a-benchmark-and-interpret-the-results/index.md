
<a id="sd-20"></a>

## 20. Design a benchmark and interpret the results

Foundation review · [0.2](#sec-0-2) · [0.4](#sec-0-4) · [0.15](#sec-0-15)

[Contents](#contents) · [20.1](#sec-20-1) · [20.2](#sec-20-2) · [20.3](#sec-20-3) · [20.4](#sec-20-4) · [20.5](#sec-20-5) · [20.6](#sec-20-6) · [Formulas](#sd-25) · [Worked cases](#math-map)

"This machine handles 10,000 RPS" leaves out the operation mix, data sizes, key distribution, generator location, duration, errors, latency, write durability, and queue behavior. Write a falsifiable prediction before running the test. For example, at 300 operations/s a composite index will cut search p95 by at least 20 ms, add at most 10 ms to write p95, and preserve the result set. The numbers in this chapter are examples.
