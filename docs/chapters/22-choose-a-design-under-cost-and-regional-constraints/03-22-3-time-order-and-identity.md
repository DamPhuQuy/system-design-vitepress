
<a id="sec-22-3"></a>

### 22.3. Time, order, and identity

A posts at 10:00:05 on its clock. B sees the post and comments at 10:00:03 on its own clock. Sorting timestamps puts the comment first.

Use wall time for calendar events and a monotonic clock for local durations. Never subtract unrelated monotonic clocks. If two physical timestamps have error bounds $\epsilon_1,\epsilon_2$, the difference may be off by $\epsilon_1+\epsilon_2$. Overlapping uncertainty intervals leave order unresolved by timestamps alone.

[Lamport’s happened-before relation](https://lamport.azurewebsites.net/pubs/time-clocks.pdf) follows local program order, message send before receipt, and transitivity. Increment a logical clock on each event. On receiving timestamp $m$, set $L=\max(L,m)+1$. If A happened before B, then $L_A<L_B$. The converse fails. Breaking ties by node ID produces a consistent display order without establishing causality.

TủĐề often needs order only within one class. Increment its version and write the change and outbox record in one transaction. If version 9 follows 7, a verified full snapshot may replace 7. Applying only delta 9 loses delta 8. Fetch missing changes or rebuild. A database sequence can have gaps and commit out of order.

A local sequence is compact with one allocator. Random UUIDs allow independent generation and cost index space. For $n$ independent uniform draws from $M$ possibilities, with $n$ small relative to $M$,

$$
P(\text{collision})\approx1-\exp[-n(n-1)/(2M)].
$$

A billion UUIDv4 values with 122 random bits give about $9.4\times10^{-20}$. A faulty generator invalidates the estimate. Keep uniqueness constraints and handle conflicts. UUIDv7 includes time for ordering convenience. Neither format proves commit order or grants access. An idempotency key identifies intent and can expire independently of the resource ID. See [RFC 9562](https://www.rfc-editor.org/rfc/rfc9562).
