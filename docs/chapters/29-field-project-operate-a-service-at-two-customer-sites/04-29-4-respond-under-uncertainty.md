
<a id="sec-29-4"></a>

### 29.4. Respond under uncertainty

At 08:00 the operator says “We cannot trust the list.” Ask whether it is empty, stale or misleading. Preserve the affected cohort and release identifiers. Put manual checks back in charge before experimenting. Give the site a specific time for the next update.

| Observation | First reversible action | Discriminating test |
|---|---|---|
| Expected slots rise, receipts stop | Show unknown status, preserve device buffers and limit replay bursts | Compare local durable counts, outbound attempts, proxy receipts and rejected identities |
| Receipts arrive, visibility stalls | Keep the last verified timestamp visible and isolate expensive consumers | Follow one slot through commit, projection and a real UI read |
| Fresh flags disagree with inspection | Disable recommendations at that site and retain the raw decision version | Replay approved fixtures through old and new decoders with the same model, then vary the model alone |
| Only the dashboard loses data | Declare monitoring uncertainty and use an independent check | Reconcile stored outcomes with a client probe and inspect telemetry export drops |
| Reconnect causes overload | Limit catch-up separately from current work | Track original due time, oldest unsent age, current deadlines and duplicate rate |

**An SRE update.** “Site B missed 25 of 100 reporting deadlines in the observed round. Staff are using manual checks. Site A met this round’s delivery target. We are comparing device buffers with ingress receipts. We will update the site lead at 08:20.”

**An FDE follow-up.** “Please show us which rooms you checked manually and whether the fallback list omitted any. We will compare the same roster against the restored view. We will keep recommendations disabled until your shift lead verifies a full round.”

Both updates concern the same incident. The first supports coordination and containment. The second checks whether the mitigation actually works in the customer’s workflow. Assign one incident lead and one agreed external communication channel so the accounts stay consistent.

#### Size offline recovery

A larger pilot generates 12 events/s at one site. Events occupy 900 stored bytes each before index and filesystem overhead. A two-hour isolation produces $12\times7200=86{,}400$ events and 77.76 decimal MB of payload. Measure actual bytes per event on the device. Include journal space, compaction, interrupted uploads and a reserve for current writes. Define a maximum outage the buffer can support and what becomes unknown after it fills.

Suppose ingestion can sustain 30 **distinct** events/s from that site without harming other tenants. With 12 new events/s the ideal excess drain rate is 18/s. Catch-up takes $86{,}400/18=4{,}800$ seconds, or 80 minutes. If 30/s counts attempts and 20% make no new progress, useful capacity drops to 24/s and catch-up takes two hours. If useful capacity falls to 12/s or below, the backlog cannot drain under these assumptions.

Give fresh work a reserved share and retain a bounded share for backfill. Observe both classes. A strict oldest-first replay can make every new slot late. A strict newest-first policy can starve audit recovery. Telemetry exporters can have their own queues and losses. Inspect [OpenTelemetry Collector resiliency](https://opentelemetry.io/docs/collector/resiliency/) separately from the business buffer.
