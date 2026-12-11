
<a id="sec-1-6"></a>

### 1.6. Draw views for different readers

In [ISO/IEC/IEEE 42010:2022](https://www.iso.org/standard/74393.html), a stakeholder has a concern about the system. A viewpoint defines how to describe it. A view applies that convention. For example, “boxes are deployable units and shading marks failure domains” defines a convention. A diagram showing the API and database on host H applies it.

For an order service with two engineers and an external carrier, draw only the views that answer real questions.

| Reader | Question | Show |
|---|---|---|
| Product owner and carrier | Who handles an accepted but unshipped order? | Actors, external systems, ownership, acknowledgment contracts |
| Developer | Who can change inventory? | Modules, allowed dependencies, write interfaces, constraints |
| Tester | What if the reply disappears at commit? | Runtime sequence, durable points, timeouts, retries, reconciliation |
| Operator | Can one host failure remove both apps? | Processes, hosts, power, network, disks, recovery paths |
| Data owner | Where must shipping details be erased? | Copies, access, retention, and restore behavior |

Cross-check the views. Every runtime call needs an interface, route, permission, and failure policy. Every confirmation needs storage that survives the promised fault. Every copy needs an owner, freshness rule, and removal path. Two processes on one VM tell you nothing about surviving VM loss until you see the deployment view.

Trace a requirement through the design. Q1 promises survival after app failure. D1 commits the order and shipping intent together. T1 stops the app after commit but before reply. O1 reconciles confirmation IDs with orders and pending work. Change Q1 to include disk loss and both the decision and the test need review.
