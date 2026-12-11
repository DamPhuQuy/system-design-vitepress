### What was tested for Chapters 25–29

| Exercise | Evidence collected | What still requires a real environment |
|---|---|---|
| Kubernetes | Deployment and Service passed standalone 1.32 schema checks. Eight offline tests exercised the HTTP handler, observer decisions and scoped cleanup logic | Docker, kind and kubectl were unavailable. Live admission, rollout, routing, scheduling and cleanup remain unverified |
| DevOps and CI/CD | Ran local staging, promotion of the same bytes, failed live fixture, rollback, stale approval rejection, tamper and revision checks, corrected release and the shell steps of the practice workflow | No hosted GitHub execution, environment approval, registry, infrastructure apply or real target deployment |
| SRE | Seven budget assertions, duplicate checks and five incident tests passed. Prometheus 2.53.3 verified five rules, four rule-test groups and six dashboard queries on both historical scenarios | Grafana rendering, real alert delivery, duty handoff and sustained reduction in toil need separate evidence |
| FDE | Local import, replay, isolation, twelve rejection cases, withdrawal and read-only reopening passed. The synthetic pilot correctly held expansion despite aggregate improvement | Real source authentication, customer constraints, model evaluation, adoption and signed acceptance remain open |
| Two-site project | Ran all three cohorts, loopback HTTP, competing writes, lost reply, persistent reopen and isolated restore. Live Prometheus scrapes matched expected site ratios | No real device, production identity, trained model, network partition, physical crash, user interface or customer deployment |

Keep synthetic, local and customer evidence separate when presenting these exercises. The book links the technical sources alongside each decision. The role descriptions inform the practice cases. They do not define a universal hiring standard.

