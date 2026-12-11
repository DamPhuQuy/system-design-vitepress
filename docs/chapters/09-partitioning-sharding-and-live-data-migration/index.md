
<a id="sd-9"></a>

## 9. Partitioning, sharding, and live data migration

Foundation review · [0.9](#sec-0-9) · [0.10](#sec-0-10) · [0.17](#sec-0-17)

[Contents](#contents) · [9.1](#sec-9-1) · [9.2](#sec-9-2) · [9.3](#sec-9-3) · [9.4](#sec-9-4) · [Formulas](#sd-25) · [Worked cases](#math-map)

TủĐề has a million accounts. How many databases does it need? One primary may suffice if object storage serves most bytes as video and transactions read just a few rows. Even a small class can slow down when everyone needs the same lock, with plenty of RAM left. Find the limit you are hitting.
