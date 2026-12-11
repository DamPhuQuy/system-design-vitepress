
<a id="sec-4-2"></a>

### 4.2. Separate setup latency from transfer time

Round-trip time (RTT) measures a trip to a peer and back. Time to first byte (TTFB) depends on where the measuring tool starts its clock. Consider a small GET on a fresh connection. DNS takes $D$, and the RTT to the HTTPS endpoint is $R$. Assume no redirects, loss, early data, or overlapping phases. A normal TCP handshake takes one RTT, and a full TLS 1.3 handshake typically takes another. Let $S$ run from request arrival at the endpoint to the first byte it sends, including time spent waiting for the origin.

$$
T_{first} \approx D+R+R+R+S.
$$

The third RTT covers the GET on the way out and the first byte on the way back. With $D=15$ ms, $R=50$ ms, and $S=40$ ms, expect 205 ms. A ready connection cuts that to 90 ms. Reducing a SQL call from 15 to 5 ms saves at most 10 ms in either case.

The *critical path* is the chain of dependent work that determines completion time. If a request needs two independent results and the calls run in parallel for 30 and 50 ms, budget about 50 ms plus coordination. If the second call needs an ID from the first, budget 80 ms. Work out the path for each execution before computing percentiles.

Let $B$ be the remaining content bytes after the first byte arrives. Goodput $g$ measures useful content bits received per second. At a roughly steady rate,

$$
T_{last} \approx T_{first}+\frac{8B}{g}.
$$

A 2 MB PDF (decimal units) takes about two seconds to transfer at 8 Mbit/s. A 200 ms target for the whole file is impossible at that rate. If the student wants to start reading, measure time to the first visible page too. Check whether the file layout, delivery method, and reader support early display. With compression, count bytes on the same basis as goodput. If measured streaming throughput already includes content generation, adding that time again double counts it.

Reusing connections saves handshakes but requires limits on idle connections and handling peers that close them. Serving content nearby reduces $R$ on the edge hop. A trip back to the origin still contributes to $S$. TLS 1.3 also allows early data (0-RTT) on some resumed sessions. Since peers can receive replays, review replay handling before accepting enrollments or payments this way. See [TLS 1.3 §8](https://www.rfc-editor.org/rfc/rfc8446.html#section-8) and [HTTP Early Data, RFC 8470](https://www.rfc-editor.org/rfc/rfc8470.html).

**Why might a 100 Mbit/s link deliver only 6.55 Mbit/s?** To sustain $C$ bits/s over an RTT of $R$ seconds, the sender needs roughly the bandwidth-delay product (BDP) in flight. Let $C$ be the maximum available rate for this flow and $W$ its effective window in bytes.

$$
BDP_{bytes}=CR/8,\qquad
g \lesssim \min(C,8W/R).
$$

Both the sender's congestion window and the receiver's advertised window constrain $W$. At $R=80$ ms, filling a 100 Mbit/s path takes about 1 MB in flight. A 64 KiB limit gives $8\times65536/0.08$, about 6.55 Mbit/s. Slow start, loss, overhead, application speed, and competing flows can lower the observed rate. Measure before enlarging buffers across thousands of connections. See [RFC 5681 §§2 and 3](https://www.rfc-editor.org/rfc/rfc5681.html#section-2) and [TCP Window Scale, RFC 7323 §2](https://www.rfc-editor.org/rfc/rfc7323.html#section-2).
