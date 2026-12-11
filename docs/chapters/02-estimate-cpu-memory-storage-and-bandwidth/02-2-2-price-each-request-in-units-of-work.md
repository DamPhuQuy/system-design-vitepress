
<a id="sec-2-2"></a>

### 2.2. Price each request in units of work

Exclude video bytes served directly by a CDN. One CPU-second means one core busy for a second. Waiting for the network may use very little CPU.

| App route | Requests/s | CPU time/request | Queries/request | Response |
|---|---:|---:|---:|---:|
| Catalog | 800 | 2 ms | 0.25 | 8 kB |
| Search | 150 | 6 ms | 2 | 20 kB |
| Booking | 50 | 10 ms | 3 | 1 kB |

For resource $r$, sum $\lambda_i d_{ir}$ over request classes. Here $d_{ir}$ is mean demand per request. The table gives

- $1.6+0.9+0.5=3$ busy cores.
- $200+300+150=650$ queries/s. Writes also update indexes and the write-ahead log (WAL).
- $6400+3000+50=9450$ kB/s, or 75.6 Mb/s of payload.

Divide required CPU seconds per second by the number of equivalent cores $m$. Demand can exceed 100%. Measured utilization on those cores cannot. If latency tests and scaling delay justify a 65% target, budget $\lceil3/0.65\rceil=5$ cores. Retest under the real container quota, contention, and garbage collection. Without a profiler, subtract estimated background CPU from the process CPU delta and divide by requests over the same interval. This estimates the average for that mix.

The catalog figure assumes one query per cache miss and 75% hits. If hits fall to 25%, catalog demand rises from 200 to 600 queries/s. Total demand reaches 1,050/s. A shift toward bookings can increase lock contention at unchanged traffic. Model normal load, peak load, and dependency failure. Change one assumption at a time first.
