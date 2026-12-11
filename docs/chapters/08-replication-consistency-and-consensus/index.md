
<a id="sd-8"></a>

## 8. Replication, consistency, and consensus

Foundation review · [0.10](#sec-0-10) · [0.15](#sec-0-15) · [0.16](#sec-0-16)

[Contents](#contents) · [8.1](#sec-8-1) · [8.2](#sec-8-2) · [8.3](#sec-8-3) · [8.4](#sec-8-4) · [8.5](#sec-8-5) · [8.6](#sec-8-6) · [8.7](#sec-8-7) · [Formulas](#sd-25) · [Worked cases](#math-map)

A student submits an enrollment request. On refresh the page shows no reservation. Ten seconds later the student's name appears. Before inviting a retry, distinguish a failed transaction, a successful commit whose response went missing, and a successful commit followed by a stale replica read. All three can produce the same initial screen.
