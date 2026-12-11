
<a id="sec-29-2"></a>

### 29.2. Design the denominator before the API

A backend that measures only received requests cannot see a silent device. Generate expected checks from the approved site roster and schedule. Version both. Freeze eligibility before the interval. A planned retirement can remove future slots. Deleting a failed device from yesterday’s roster must not erase yesterday’s failure.

```mermaid
flowchart TD
  R[Approved schedule] --> E[(Expected checks)]
  D[Device and classifier] --> B[Local durable buffer]
  B --> I[Authenticated ingestion]
  I --> O[(Observed checks)]
  E --> J[Reconcile by site and slot]
  O --> J
  J --> V[Staff review list]
  H[Independent inspection] --> Q[Evaluate pilot]
  V --> Q
```

The diagram separates three kinds of evidence. The schedule tells you what should exist. Delivery records tell you what reached the workflow. Independent inspections tell you whether a flag was helpful. If one team silently uses the other team’s table as its denominator, the dashboard can improve when devices disappear.

| Contract element | Decision in the exercise | Change for deployment |
|---|---|---|
| Identity | One stream per site, unique `(site, slot)` | Derive tenant and device from verified identity. Bind to a schedule version and stable slot ID |
| Retries | A duplicate flag returns the recorded result | Compare canonical payload and schema version. Quarantine conflicting reuse without replacing the original |
| Time | Shared synthetic clock in seconds | Record event, receipt and first visibility separately. Bound clock error and label ambiguous deadlines |
| Durability | One SQLite transaction records an observation | Define exactly when the device may delete its buffered event. Test power loss on both sides of the acknowledgement |
| Late data | Keep for audit, count as late | Prevent an older slot from overwriting current state. Record corrections separately |
| Labels | Every slot has a known inspection outcome | Version labels, record delays and adjudicate disagreements. Report coverage and reasons for missing labels |

For an interval whose deadlines have all passed, let $N$ be scheduled slots, $T$ timely visible results, $L$ late results and $M$ slots still missing at a declared cutoff. Each slot takes exactly one category. Then

$$
N=T+L+M, \qquad SLI_{timely}=T/N.
$$

Late backfill can move a slot from missing to late. It cannot turn an originally missed deadline into a timely success. Keep the original first-visible evidence. If visibility itself was unobserved, give an uncertainty interval or apply a stated conservative policy. A durable insert proves visibility only in the fixture, where insertion represents publication.

Let $F$ be slots flagged in time, $Y$ independently confirmed issues and $P$ the intersection. With complete labels, timely precision is $P/F$ and workflow recall is $P/Y$. Report undefined ratios for zero denominators. A missed issue due to a dead link counts against workflow recall even if the device classified it correctly. Measure model recall separately on inputs with ground truth and an available model output.

When only a sample receives independent inspection, publish the sampling design. Checking flagged rooms alone makes missed issues invisible. For known inclusion probabilities $p_i>0$, one estimate of total issues sums $y_i/p_i$ over inspected slots, where $y_i$ is the binary issue indicator. Estimate timely true positives the same way and use the ratio with appropriate uncertainty. A ratio of estimated totals can be biased in small samples. Preserve site and day clusters when estimating uncertainty. Unknown selection probabilities or uninspected strata limit what you can infer.

See [Google’s SLO workbook](https://sre.google/workbook/implementing-slos/) for user-centered indicators and [NIST’s AI RMF measurement guidance](https://airc.nist.gov/airmf-resources/playbook/measure/) for evaluation in context.
