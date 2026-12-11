
<a id="sec-13-2"></a>

### 13.2. How much traffic do retries create?

Ask why the attempt failed and what repeating it could do. Invalid input needs correction. A serialization failure may require restarting the entire transaction. Retry a transient network error only when there is time and repetition is safe. If an operation writes to a database and sends email, separate delivery through an outbox or an equivalent mechanism. Reusing a request ID helps only if the receiver enforces deduplication.

Let $m$ be the maximum number of attempts, **including the first**. Assume independent outcomes, a constant probability $p$ that an attempt needs a retry, and enough time for every allowed attempt. Attempt $i$ occurs only if all $i-1$ previous attempts needed a retry. Adding the expected indicators for each attempt gives

$$
E[N]=\sum_{i=1}^{m}P(N\ge i)=1+p+\dots+p^{m-1}
=\frac{1-p^m}{1-p},\quad p<1.
$$

At $p=1$, every operation takes exactly $m$ attempts. With $m=3$ and $p=0.2$, the mean is 1.24 calls per operation. In steady state, 1,000 operations/s generate about 1,240 calls/s. If every failure triggers another attempt up to the limit, the final failure probability in this model is $p^m=0.008$. During a sustained outage, failures are correlated. Measure the fraction reaching each attempt $i$ and add those fractions, or divide total attempts by original operations in the same cohort.

Three nested layers that each allow three attempts can generate $3^3=27$ calls at the bottom if every attempt reaches the next layer. Check for implicit retries in SDKs, proxies, and drivers. Give the layer that understands the operation control over retries. Limit attempts per operation, total elapsed time, and aggregate retry traffic.

Exponential backoff with **full jitter** draws a random delay before retry $k$, starting at $k=0$.

$$
b_k=\min(b_{max},b_{base} 2^k),\qquad d_k\sim U(0,b_k),\qquad E[d_k]=b_k/2.
$$

For $b_{base}=50$ ms and a 400 ms cap, the first three upper bounds are 50, 100, and 200 ms. Random delays spread out clients that failed together. Respect a server's `Retry-After` and skip the attempt if the delay would exhaust the deadline. An example retry budget allows 10 extra attempts per 100 new operations over a long interval, with a cap on accumulated credits.

Measure how many operations succeed on time after an initial failure and how many extra calls each such success costs. Count lost responses after a successful first commit separately. A success after a retry tells you the sequence of events. To estimate the net benefit, run the same fault scenario twice, once with fewer retries, and compare both load and useful completions. If two groups share an overloaded database, one group's retries can depress the other's success rate.

**Apply the reasoning to payments.** A gateway loses the response to `POST /charges`. The user clicks again with the same payment ID. If each retry sends the provider a new key, the provider can charge twice even with a unique constraint in the local database. Carry the business identifier through every layer. Distinguish an identical replay from reuse of a key for a different amount. Know when the provider's deduplication window ends and how to reconcile later. If the provider offers neither reliable deduplication nor lookup, mark the payment pending reconciliation. [RFC 9110 §9.2.2](https://www.rfc-editor.org/rfc/rfc9110#section-9.2.2) defines idempotence by the intended effect. Deleting twice may yield different status codes and the same final state.

The [AWS Builders' Library on timeouts, retries, and jitter](https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/) and [Google SRE on cascading failures](https://sre.google/sre-book/addressing-cascading-failures/) give examples from particular services. Measure the corresponding parameters on your own system.
