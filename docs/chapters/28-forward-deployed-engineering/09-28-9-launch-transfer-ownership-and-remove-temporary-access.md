
<a id="sec-28-9"></a>

### 28.9. Launch, transfer ownership and remove temporary access

A pilot becomes operational when the customer can run it through ordinary changes and failures. Invite the future operator to the first rehearsal. Use Chapter 26 for artifact promotion and Chapter 27 for incident roles and reliability review. If the site uses Kubernetes, test the same package and policy assumptions in its approved environment.

| Point in delivery | Who decides in this example | Evidence and fallback |
|---|---|---|
| Before real data | Customer security owner | Approved field list, identities, retention, outbound destinations and negative access tests. Stay synthetic if blocked |
| Before staff exposure | Desk lead and source maintainer | Reconciled import, reviewed shadow errors and a working manual path |
| Before wider release | Sponsor and duty operator | Mature cohort results by shift, known exceptions, tested disablement and support coverage. Keep pilot scope if uncertain |
| Before handoff | Receiving service owner | Customer performs recovery independently, confirms escalation and accepts remaining risks |
| After departure | Customer access administrator | Remove temporary identities, rotate shared test credentials where used, review retained evidence and verify denied reentry |

**Run the handoff drill.** The original engineer stays silent. Give the receiving operator a synthetic ticket that fails to appear and a notice that an update is due tonight. Ask them to find the last confirmed revision, identify a stalled importer, disable suggestions, keep intake available, restore a known artifact and configuration, replay safely and prove convergence. Then rotate an integration credential and process one allowed and one forbidden case. Time the drill from the first symptom through the final verified result. Every private hint becomes a documentation defect.

Leave a concise operating packet. Include the architecture and trust boundaries, source contract, artifact digest, configuration and migration history, permitted evidence, dashboard definitions, symptoms and actions, rollback limits, unresolved cases, owners with deputies, escalation hours, expiry dates and a tested support contact. Include deletion and decommission steps. For a disconnected site, demonstrate one update using only artifacts and documentation available inside the boundary.

#### Decide what belongs in the product

Compare two deployments. The first university needs department codes mapped to local names. A second uses another naming scheme but also loses changes when exports restart. Keep names in tenant configuration. Investigate whether both sites need a common resumable importer. A source with no stable position may need a separate adapter. Generalizing too early can hide a real difference in guarantees.

Send product engineering a sanitized reproduction, affected workflows, frequency and cost, the current workaround, the smallest common capability, incompatible assumptions, maintenance owner, test fixtures and a migration path for the first site. Ask a second engineer to integrate a new tenant from the documentation alone. Measure time to first reconciled import and count code changes. If a new tenant requires a fork, identify which policy or interface leaked into the shared implementation.

#### Independent assignment

A second customer cannot allow outbound traffic, supplies one nightly CSV, reuses ticket IDs each term and needs daytime deletion to take effect within 15 minutes. Its sponsor asks for the same live suggestions by Monday. Before reading further, submit a scope decision, a data contract, a customer-facing update and a test that could reverse your decision.

A nightly file cannot establish a daytime deletion bound on its own. Ask whether an approved local authority can provide fresh checks or withdrawals. If it cannot, disable the protected path when freshness expires or propose a narrower workflow that never serves copied protected records. Name tickets by customer, term and source ID. Require complete export manifests, test a partial upload and rehearse an offline upgrade. Offer a synthetic demonstration while the unresolved dependency remains explicit.

A strong submission lets a reviewer trace one customer promise through a field, a permission, a failure, a measurement and an operational owner. Keep the claim open if any link lacks evidence.
