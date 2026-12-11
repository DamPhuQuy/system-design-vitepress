
<a id="sec-1-3"></a>

### 1.3. Specify the contract and failure model

For example, require 99.5% of eligible catalog reads over 30 days to return correct data within 200 ms at the HTTP edge. Measure the browser separately to include DNS, network, and rendering.

A truthful “class full” can count as a successful technical response. Track allocation and fairness separately. Reconcile with inventory to catch a service that always says “full.”

Start with crashes and restarts, lost responses, duplicates, reordering, delay, clock skew, and full disks. Treat regional loss separately. Document trusted actors, shared dependencies, and what survives restart. Crash tolerance alone gives no guarantee against a node that deliberately lies.

**Check.** Can you grade bookings by HTTP 200 alone? A 200 sent before a transaction rolls back gives a false positive. A correct 409 for a full class gives a false negative. Record the business outcome and verify durable state independently.
