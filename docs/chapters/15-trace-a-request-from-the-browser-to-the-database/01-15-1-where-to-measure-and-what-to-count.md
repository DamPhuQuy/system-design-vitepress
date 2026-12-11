
<a id="sec-15-1"></a>

### 15.1. Where to measure and what to count

Draw the path of one click. Mark queues, retries, handoffs and the point where the system confirms the outcome. One enrollment can produce two HTTP attempts and one commit. A PDF served from a CDN cache can produce zero origin requests. A video API can accept work at noon, return 202 in 40 ms and deliver a playable video at 12:15. Counting backend requests alone misses something in each case.

| Question | Measurement and denominator | Blind spots |
|---|---|---|
| Could the student open the exam? | Time to render page one in the browser for each eligible attempt to open it | Closed tabs, blocked beacons, loss of connectivity before reporting |
| Did the request reach the edge? | Each attempt that reached the CDN or proxy | DNS and TLS failures before HTTP. Origin logs also miss edge hits |
| Did the API handle it correctly? | Record the outcome in server middleware at completion using a bounded set of reasons | The client may have given up. A 200 can carry the wrong result |
| Did one enrollment reserve exactly one seat? | Reconcile durable database state by logical operation | Retries multiply logs. The process can die between committing and incrementing a counter |
| Can someone play the video? | Time from durable acceptance to readable output. Count overdue unfinished jobs too | Measuring only completed work hides stuck jobs |

Run an external probe that signs in with a test account, opens a known exam and checks its contents or checksum. Separate synthetic activity in production reports. A black-box probe tests the whole path it traverses. White-box measurements help locate faults inside it. Real user monitoring (RUM) shows the mix of devices and networks. A probe on the server skips most of the user's network path. A minute between probes leaves room for an undetected ten-second outage. See [Google SRE on monitoring distributed systems](https://sre.google/sre-book/monitoring-distributed-systems/) for latency, traffic, errors and saturation.

To check a proxy measure, match 1,000 operations to observed outcomes in test browsers. The proxy reports 980 successes, but only 940 of those render correctly. Of the 20 reported failures, ten still render from a fallback cache. Users saw 950 successes. The proxy overstates success by just three percentage points while missing 40 of the 50 actual failures. Break the results down by device and version. Test machines with good connectivity tell you little about phones on poor networks. Set a review date and repeat the comparison after changing the CDN or PDF reader.

For payments, compare HTTP success with the ledger and receipt of exactly one payment. For search ingestion, check whether a query returns the required version after the worker acknowledges the message. If a metric can improve when the service skips essential work, write a test that makes it skip that work.
