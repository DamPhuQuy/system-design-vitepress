
<a id="sec-1-5"></a>

### 1.5. Product quality and user outcomes

An API can return the right JSON in 50 ms while a confusing screen makes users submit three times. Measure task completion, time until users know the outcome, and requests for help. Revisit the results when the context changes from a stable laptop to a phone losing signal. Collect only necessary data with appropriate permission.

The following order-service examples apply the nine product qualities in [ISO/IEC 25010:2023](https://www.iso.org/standard/78176.html). See also the [SQuaRE overview](https://www.iso25000.com/index.php/en/iso-25000-standards/iso-25010).

| Quality | Evidence worth collecting |
|---|---|
| Functional suitability | Check ordering, edits, partial cancellations, refunds, duplicates, and cutoff times against business rules. |
| Performance efficiency | Measure latency, CPU seconds per good order, space, and saturation together. |
| Compatibility | Run old and new clients together. Check competing workloads on shared hosts. |
| Interaction capability | Test recovery from mistakes and disconnections, keyboard access, and accessible status updates. |
| Reliability | Interrupt each acknowledgment step. Measure disruption, loss, and service during recovery. |
| Security | Test account boundaries, integrity, approvals, and audit records. |
| Maintainability | Change a shipping rule. Count affected modules and inspect debugging time and regression tests. |
| Flexibility | Rebuild elsewhere, move data, replace a dependency, and time rollback. |
| Safety | Identify possible harm to people, property, or the environment. Define warnings, safe states, and intervention rights where relevant. |

In distributed systems, *safety* rules out bad histories detectable in finite time. Product safety concerns harm. A data invariant can reduce a hazard, but hazard analysis asks broader questions. Security also considers unauthorized actions. Reliability includes continuity. Many short outages can interrupt more long sessions than one outage of equal total duration.

Try closing a tab after submitting an order. On return, can a keyboard user distinguish accepted, pending, rejected, and unknown outcomes? Can they check without resubmitting? Measure duplicate orders. See [WCAG 2.2 on status messages](https://www.w3.org/TR/WCAG22/#status-messages).
