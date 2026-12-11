
<a id="verification-map"></a>

### How to check a claim in this edition

The December 2026 review covered Chapters 0–29 and the appendices by topic. It sampled claims against the references below, recalculated worked examples and exercised the companion. A specification tells you what compliant implementations promise. A product manual describes a release. An experiment records one environment. A local policy, such as a 5% performance margin, still needs a decision owner.

Use this table when upgrading. Record the deployed versions, the claim you rely on, the observation that would contradict it and what you actually saw. Follow the matching release manual when a link tracks the latest documentation. The versions in the evidence tables identify experiments. Choose maintained releases for new deployments.

| Area | Primary reading | A check worth repeating |
|---|---|---|
| Processes and concurrency | [Java memory model](https://docs.oracle.com/javase/specs/jls/se21/html/jls-17.html), [JEP 491](https://openjdk.org/jeps/491), [Linux epoll](https://man7.org/linux/man-pages/man7/epoll.7.html) | Force the interleaving. Inject a failed assertion into the reader and require a failing process exit. Repeat pinning observations on the deployed JDK |
| Capacity, probability and cost | [NIST confidence intervals](https://www.itl.nist.gov/div898/handbook/eda/section3/eda352.htm), [Software Carbon Intensity](https://sci.greensoftware.foundation/) | Change the denominator, correlation or system boundary. Recalculate the decision |
| Browser, proxy and identity | [HTTP semantics](https://www.rfc-editor.org/rfc/rfc9110), [caching](https://www.rfc-editor.org/rfc/rfc9111), [browser OAuth](https://www.rfc-editor.org/rfc/rfc10017.html), [NGINX real IP](https://nginx.org/en/docs/http/ngx_http_realip_module.html) | Trace a request from a sibling origin. Identify the trusted proxy hop and which code can act with the session |
| Storage and restore | [PostgreSQL isolation](https://www.postgresql.org/docs/current/transaction-iso.html), [continuous recovery](https://www.postgresql.org/docs/current/continuous-archiving.html), [SQLite backup](https://www.sqlite.org/backup.html) | Lose the source row while retaining the target. Determine who can authorize a deletion |
| Messaging | [RabbitMQ quorum queues](https://www.rabbitmq.com/docs/quorum-queues), [Kafka KRaft](https://kafka.apache.org/40/operations/kraft/), [producer configuration](https://kafka.apache.org/40/configuration/producer-configs/) | Track one effect across redelivery. Stop one leader and compare two write policies |
| Infrastructure and delivery | [Kubernetes EndpointSlices](https://kubernetes.io/docs/concepts/services-networking/endpoint-slices/), [GitHub deployment environments](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments) | Break routing while replicas stay ready. Try a stale approval against a changed artifact |
| Observability | [OTel data model](https://opentelemetry.io/docs/specs/otel/metrics/data-model/), [Collector resilience](https://opentelemetry.io/docs/collector/resiliency/), [PromQL functions](https://prometheus.io/docs/prometheus/latest/querying/functions/) | Lose an interval during restart. Check whether the dashboard silently treats missing observations as zero |
| SRE | [Alerting on SLOs](https://sre.google/workbook/alerting-on-slos/), [example budget policy](https://sre.google/workbook/error-budget-policy/) | Recompute burn from event counts and change one low-volume cohort. State your own escalation threshold |
| Performance and correctness | [Python profilers](https://docs.python.org/3/library/profile.html), [JMH](https://openjdk.org/projects/code-tools/jmh/), [PostgreSQL prepared queries](https://www.postgresql.org/docs/16/sql-prepare.html) | Keep the wrong result consistent across both implementations. Check it against independently specified expected output |
| Field engineering and AI | [NIST AI RMF](https://www.nist.gov/itl/ai-risk-management-framework), [Generative AI Profile](https://doi.org/10.6028/NIST.AI.600-1) | Remove a site's access or data feed. Inspect customer outcomes, unauthorized disclosures and the denominator. These frameworks inform risk decisions. Employers define the FDE role |

The checks in the last column include transfer exercises. The tables below distinguish executed work from tasks that still require your environment. Earlier observations remain labeled by their original setup. A successful rerun increases confidence in that case. It cannot prove every formula, source link, schedule or deployment configuration.

