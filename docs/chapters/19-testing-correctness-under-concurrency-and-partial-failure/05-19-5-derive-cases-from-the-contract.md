
<a id="sec-19-5"></a>

### 19.5. Derive cases from the contract

Suppose enrollment opens for $[t_{open},t_{close})$. The server checks UTC time to the millisecond when it starts processing a new request. This policy can reject a request that reached the gateway before closing but waited in a queue. If the university promises to honor arrival time, capture a trusted timestamp at admission and change the oracle.

**Equivalence partitioning** groups inputs that the specification says should behave alike. Pick examples before, during, and after the window. For boundary tests, check one millisecond before opening ($t_{open}-1$ ms), exactly at opening, just after opening, just before closing, exactly at closing, and one millisecond later. Use a controllable clock to avoid scheduler jitter. If the system stores whole seconds, change the boundary step accordingly.

A decision table captures interactions. Assume the caller still has permission and any reused idempotency key is valid for the same student and class. Read the rows in order. “Any” means that column cannot change the result once the preceding conditions match.

| Key and payload | Window | Already enrolled | Free seats | Expected effect |
|---|---|---|---|---|
| Used key, different payload | Any | Any | Any | Report conflict, leave state unchanged |
| Used key, same payload, result available | Any | Any | Any | Return the historical result without applying it again |
| New key | Closed | Any | Any | Reject, leave state unchanged |
| New key | Open | Yes | Any | Report existing enrollment, leave state unchanged |
| New key | Open | No | 0 | Report full class |
| New key | Open | No | Positive | Create one enrollment and consume exactly one seat |

Test pending keys, expired keys, and revoked permissions separately. A retry while the first operation runs might get a pending status and look up the result later. Whichever reply you choose, verify that the retry adds no effect. See [ISTQB Foundation, section 4.2](https://www.istqb.org/wp-content/uploads/2024/11/ISTQB_CTFL_Syllabus_v4.0.1.pdf) on black-box test design.

For a state transition test, start with one seat. An enrolls with key K and cancels with H. Bình takes the seat with B. An's old client retries K before the deduplication record expires. The table says to return K's original result. Bình keeps the seat. A UI displaying the current occupant must fetch current state. Repeating K several times in a row would miss this case.

To generate longer tests, maintain a set of current occupants and a separate dictionary of results by key. At each step, generate a new operation or reuse a key. Apply the table to the model, call the real service, and compare the response, roster, and invariants from section 19.1. Keep the oracle independent of production decision code. When a sequence fails, shorten it while preserving the conditions that trigger the failure. Try a few sequences by hand before using a library such as [Hypothesis for stateful testing](https://hypothesis.readthedocs.io/en/latest/stateful.html).

**Exercise.** A coupon service uses idempotency keys. After a coupon expires, an old client repeats a successful request to issue it. Consider the coupon lifetime, the retention period for keyed results, and the per-customer limit. What can go wrong if all three use the same TTL and the client can retry after the key expires?

**Solution.** Expiry ends the right to redeem the coupon. Deleting the deduplication record can make a retry look like a new request. A one-per-campaign rule needs a durable constraint on customer and campaign that survives key expiry. Test both sides of each deadline with a fake clock. Repeat with two simultaneous requests.
