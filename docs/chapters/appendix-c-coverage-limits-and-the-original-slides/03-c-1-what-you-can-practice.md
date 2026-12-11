### C.1. What you can practice

The earlier Vietnamese draft emphasized scaling one backend. The revised material asks you to carry the same reasoning into conflicting requirements, late data, mixed versions, and changes of ownership.

The table distinguishes reasoning through a worked case from running a test with observable results. [Appendix B](#sd-26) lists the labs actually checked. Topic counts cannot establish mastery or compliance with a standard.

| Area | What the revision adds | What remains outside the evidence |
|---|---|---|
| Prerequisites | Part 0 covers machine behavior, backend code, cloud resources, deployment, experiments and self-assessment | Provider-specific enforcement, cost and failure behavior require a real environment |
| Runtime and incident diagnosis | Linux to JVM scheduling, regional authority and five investigations with separate reviews | A guided reproduction cannot establish independent performance on a new incident |
| Requirements and architecture | Quality scenarios, views, sensitivity, and a worked decision record in 1, 22.7, and 24 | Formal ISO assessment or a full ATAM review |
| Capacity | Weighted visits, short spikes, multiple workers, and experiments in 2.5–3.7 and 20–21 | Correlated traffic, priorities, and cancellations need workload-specific tests |
| Networking and deployment | Framing, routing, conditional updates, discovery, and instance loss in 4–6 | Full networking, kernel, and cluster administration courses |
| Data modeling | Dependencies, decomposition, write skew, and retries in 7 | Storage engine implementation |
| Distributed data | Replica lag lab, fencing, shard moves, and regional authority in 8–9 and 22 | Full consensus proofs and regional outage tests |
| Caches and asynchronous work | Delivery boundaries, replay, media, search, and event time in 10–12 and 23.6 | A production media or distributed stream deployment |
| Reliability | Shared failures, business recovery, and drill design in 13, 21, and 23 | Recovery against your actual assets and deadlines |
| Security and privacy | Identity, tenant boundaries, revocation, and negative tests in 14 | System-specific security, legal, and safety reviews |
| Observability | Counter resets, sampling bias, rolling windows, and missing data in 15–18 and 21.6–7 | A verified production pipeline through notification delivery |
| Testing | Experiment design, percentile uncertainty, and expected failures in 19–21 | Long-running evidence across representative environments |
| Cost and change | Migration, rollback, and resource impact in 22 | Actual bills, electricity measurements, and an emissions inventory |
| Independent design | Inventory, partner outages, late events, and the defense in 24 | Your own project under independent review |

