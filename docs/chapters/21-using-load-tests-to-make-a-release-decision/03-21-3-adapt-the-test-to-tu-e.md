
<a id="sec-21-3"></a>

### 21.3. Adapt the test to TủĐề

Replace the URL, IDs, authentication, and oracle with those of your API. Use a separate generator. Synchronize clocks and compare client, ingress, and application counters to locate missing traffic. Behind a CDN the application may legitimately see only cache misses. Test the CDN and origin paths separately in the lab. Keep the origin private.

Give each of three flows its own distribution. For popular papers, check permissions and document versions. For enrollment, use distinct accounts and retain operation keys for reconciliation. For PDF uploads, time the journey until you can find the file and download it with the correct checksum. Label metrics by operation type. Keep individual keys in access-controlled reconciliation records. Inspect each group before the aggregate.

The next table uses **hypothetical data**, independent of the script. Each step lasts ten minutes with one request per started iteration and no interruptions. Passing requires meeting the schedule, p95 below 200 ms, errors below 1%, no sustained backlog growth, and correct business results.

| Scheduled/s | Sent/s | p95 | Errors | Backlog change | Interpretation |
|---:|---:|---:|---:|---:|---|
| 200 | 200 | 83 ms | 0.1% | 0/s | Pass if business results are correct |
| 400 | 400 | 158 ms | 0.2% | 0/s | Highest observed pass under the same condition |
| 500 | 500 | 360 ms | 0.8% | +18/s | Excess latency and growing backlog |
| 600 | 520 | 420 ms | 2.1% | +25/s | Fails at actual load. Insufficient evidence at 600/s |

For a conservative capacity claim, let $D$ contain the tested rates. Let $P(r)$ mean that rate $r$ passes all criteria over the specified duration and repetitions. The highest rate for which every **tested** rate up to it passes is

$$
C_{test}=\max\{r\in D:\ \forall x\in D,\ x\le r\Rightarrow P(x)\}.
$$

If the lowest rate fails, report no confirmed level under this rule. Autoscaling may allow a higher level to pass after a lower one failed. Keep that failure visible. Rates between test points remain unmeasured. Test both increasing and decreasing load when previous scaling decisions affect the result.

Try 450/s and nearby rates, repeat, step down, and extend the duration. Repeat with one host unavailable if the target requires that reserve. The table gives no exact ceiling at 400/s and no basis for linear interpolation. Compare time waiting for a connection, holding it, executing SQL, and waiting for I/O. If an external call inside a transaction extends the hold time, shorten the transaction and retest before enlarging the pool.
