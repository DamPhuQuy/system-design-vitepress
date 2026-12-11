
<a id="sec-19-1"></a>

### 19.1. Define correctness before writing the test

Try [the promotion incident](#sec-23-9) to separate an arrival-rate effect from a correctness bug that needs only two requests.

Let $C$ be the fixed capacity of one class, $A$ its set of active enrollment records, and $R$ its remaining seats. Assume there are no temporary holds. Every committed state must satisfy

$$
0 \le R \le C,\quad R+|A|=C,\quad
\forall u,\ |\{a\in A:a.student=u\}|\le1.
$$

Each element of $A$ has its own record ID. Converting the rows to a set of **student IDs** before checking would silently remove the duplicate you want to find.

If you introduce holds, include unexpired holds in the balance and specify when a seat returns to inventory. Storing only $A$ and deriving $R$ removes one way for the counters to drift. You still need a constraint or a way to serialize competing claims on the last seat.

A *test oracle* is the rule you use to judge an outcome. Different properties call for different evidence.

| Property | Example promise | How to look for a violation |
|---|---|---|
| Safety | Two people cannot claim the same seat at once | Interleave two transactions. Compare both replies with the records |
| Liveness | Once dependencies recover and capacity is sufficient, every valid job eventually finishes | Disconnect a worker, reconnect it, and follow each ID to a terminal state. A finite test can only report progress during the observation period |
| Timeliness | 99% of valid PDFs become available within 60 seconds of acceptance | Record acceptance and availability times. Count unfinished jobs once they miss their deadline |

Rejecting every enrollment would satisfy the seat safety rule. Test whether eligible students get seats too. Start with an empty class of 20 seats and 100 distinct eligible students. Allow enough time and assume no cancellations or infrastructure failures. Exactly 20 students should succeed. If a request times out, reconcile its operation key before classifying the outcome.
