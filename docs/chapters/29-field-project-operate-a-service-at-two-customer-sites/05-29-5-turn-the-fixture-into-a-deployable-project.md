
<a id="sec-29-5"></a>

### 29.5. Turn the fixture into a deployable project

Choose one extension at a time. Keep the original script as a reference for expected outcomes. Make one independent SQL report from raw rows so a bug shared by application counters and dashboards cannot certify a release.

1. **Backend.** Implement authenticated ingestion with an idempotent database constraint and a read API. Use a separate schedule source. Record the first successful publication, independent of retries. Prove that the same slot ID can exist at two sites without cross-site disclosure. Race a conflicting replay and restart after commit.
2. **Device or simulator.** Persist a bounded local queue before transmission. Send through the actual site proxy or an approved stand-in. Restart during upload. Reconcile generated, retained, acknowledged, rejected and explicitly lost events. Track device firmware, feature schema and model versions. Send only approved fields.
3. **Delivery.** Put the normal, link and drift fixtures in CI. Test the previous sender against the new API and the new sender against the previous API. A passing drift test means the system *detects and contains* a bad result. It gives no permission to promote that model. Promote one immutable build to a shadow site and rehearse rollback with queued old-format events.
4. **Operations.** Expose low-cardinality counters for slots due, timely, late, missing, duplicates and conflicting input. Finalize deadline outcomes once, or derive them from an auditable query. A mutable missing count is a gauge. Avoid incrementing a permanent missing counter each time the same slot is scanned. Use metrics for alerts and scoped records for investigation. Test a missing exporter separately from a silent device.
5. **Optional cluster.** Deploy the stateless service using [Chapter 25](#ch-25). Keep durable data outside disposable Pods. Kill one replica mid-batch. Then exhaust a downstream connection budget without killing a Pod. Show why replacing a healthy process cannot resolve a shared capacity limit.
6. **Customer acceptance.** Have a second person operate from the handover notes. Give them a stale list and a wrong-but-fresh list without naming the faults. Time how long they take to recognize uncertainty and recover the manual workflow. Record where they needed the author’s help. Revise and repeat.

**A useful dashboard.** Put expected versus timely slots and the oldest unclassified deadline at the top. Beside them show independent label coverage, precision and recall with raw counts and label delay. Below, split queue age, admission failures, database wait and publish delay by bounded site cohort and release. Keep the roster and customer identifiers in access-controlled drill-down records. A healthy fleet average must never hide an affected contracted site.

**Release conditions.** In this teaching case, one cross-site disclosure, a conflicting replay that overwrites a valid record or an unavailable fallback stops the rollout. For degraded timeliness, apply the agreed site policy in [Chapter 27](#ch-27). For poor recommendation quality, revert the model or mapping independently of service rollback. A new backend build may be healthy while a site-specific configuration is wrong. Preserve both versions in the evidence.
