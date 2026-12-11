
<a id="sec-13-3"></a>

### 13.3. Limit rate, concurrency, and queue length separately

At a steady 100 requests/s and 10 seconds per request on average, about 1,000 requests can be in flight. A concurrency limit of 100 can still permit thousands of requests per second if each finishes quickly. A queue absorbs short bursts at the cost of time remaining before the deadline.

| Mechanism | State | Good fit | Test the limit |
|---|---|---|---|
| Fixed window | Counter per key and time interval | Simple quotas that tolerate bursts at boundaries | Send requests just before and after a minute boundary. A limit of $L$ per minute can admit $2L$ in a short interval |
| Exact sliding window | Timestamp of each admission in the recent interval | A strict limit in any 60 seconds | Measure memory with many active keys. Grouping timestamps into smaller bins introduces boundary error |
| Token bucket | Balance and last update time | Short bursts with a sustained rate limit | Fill the bucket and send a burst |
| Leaky bucket with paced output | Pending jobs and release schedule | A dependency that needs a steady input rate | Measure wait time and drops when full |
| Semaphore | Permits in use | Protecting a pool or limiting memory-intensive work | Slow the dependency and observe the concurrency ceiling |

A token bucket holds up to $B$ tokens. It refills at $r\ge0$ tokens/s and charges $c>0$ tokens per request. From a balance $0\le T\le B$, after $\Delta t\ge0$ seconds compute $T'=\min(B,T+r\Delta t)$. If $T'\ge c$, admit the request and save $T'-c$. Otherwise reject it and save $T'$. Update the balance and timestamp atomically. If $r>0$, $c\le B$, and no other caller spends tokens, the minimum wait is $\max(0,c-T')/r$. A request with $c>B$ can never fit.

Over $h$ seconds, total admitted cost cannot exceed the initial balance plus $rh$. For a single request cost, a full initial bucket, and no resets,

$$
N_{admit}(h)\le\lfloor(B+rh)/c\rfloor.
$$

Refills while the bucket is full go to waste, so this is an upper bound. Repeated restarts that restore a full bucket break the accounting assumption.

A full bucket of 40 refilling continuously at 10/s can admit at most 70 one-token requests over 3 seconds, counting both endpoints. If all 70 arrive at the same instant at the start, only 40 pass. Charge more for report exports if measurements show higher CPU cost. [RFC 3290, Appendix A](https://www.rfc-editor.org/rfc/rfc3290#appendix-A) describes the network model. Here application cost takes the place of bytes.

If each replica owns a bucket, the aggregate limit can rise with replica count. Static quota splits waste capacity under skew. A shared atomic counter gives more consistent decisions but adds a dependency on the request path. If coordination proves expensive, allocate batches of tokens to each host. On one VPS, start locally. Key limits by account and operation class, with a coarse IP limit for anonymous traffic. An entire dorm may share a public IP.

Use [HTTP 429](https://www.rfc-editor.org/rfc/rfc6585#section-4) when a caller exceeds a quota and [503](https://www.rfc-editor.org/rfc/rfc9110#section-15.6.4) when the service temporarily lacks capacity. Document how each counts toward user experience metrics. If the Redis quota store fails, public listings might fall back to a local cap. Issuing verification codes or exporting sensitive records may warrant rejecting requests until checks recover. Compare the cost of admitting too much with the cost of denying legitimate work.
