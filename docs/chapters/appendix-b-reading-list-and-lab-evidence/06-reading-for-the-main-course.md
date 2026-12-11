### Reading for the main course

The chapters link to sources where each claim matters. Specifications define promises. Papers state models and assumptions. Product manuals describe particular versions and settings. When a link points to `latest` or `current`, check the version you run, especially for metric names, semantic conventions, exporters, replication, and CLI syntax.

| Topic | Read | Try |
|---|---|---|
| Operating systems | [Operating Systems: Three Easy Pieces](https://pages.cs.wisc.edu/~remzi/OSTEP/) | Explain why a lock and `fsync` solve different problems. |
| Performance | [Little, 1961](https://doi.org/10.1287/opre.9.3.383), [Kingman, 1961](https://www.cambridge.org/core/journals/mathematical-proceedings-of-the-cambridge-philosophical-society/article/abs/single-server-queue-in-heavy-traffic/81C55BC00A68FE6D5385638AA0B0AF37), [Harchol-Balter](https://www.cs.cmu.edu/~harchol/PerformanceModeling/book.html) | Distinguish a conservation law, an exact model result, and an approximation. |
| Databases | [CMU Database Systems](https://15445.courses.cs.cmu.edu/), [PostgreSQL](https://www.postgresql.org/docs/current/) | Trace storage, indexes, concurrency, and recovery. Reproduce an anomaly. |
| Distributed data | [Designing Data-Intensive Applications](https://dataintensive.net/) | Draw the same failure under two replication, partitioning, transaction, or stream-processing designs. |
| Research papers | [MIT Distributed Systems](https://pdos.csail.mit.edu/6.824/general.html), [Raft](https://raft.github.io/raft.pdf), [Dynamo](https://www.allthingsdistributed.com/files/amazon-dynamo-sosp2007.pdf), [Spanner](https://research.google/pubs/spanner-googles-globally-distributed-database-2/) | Compare failure assumptions, write authority, and client-visible behavior. |
| Operations | [SRE Book](https://sre.google/sre-book/table-of-contents/), [SRE Workbook](https://sre.google/workbook/table-of-contents/) | Write an objective, replay an incident, and revise an alert. |
| Telemetry | [OpenTelemetry](https://opentelemetry.io/docs/concepts/signals/), [Prometheus](https://prometheus.io/docs/practices/histograms/), [Grafana](https://grafana.com/docs/grafana/latest/) | Follow a measurement from instrumentation to a panel. Identify what gets discarded. |
| Experiments | [NIST Engineering Statistics Handbook](https://www.itl.nist.gov/div898/handbook/), [k6](https://grafana.com/docs/k6/latest/using-k6/scenarios/concepts/open-vs-closed/) | Identify the independent sample, arrival model, and uncertainty. |

For each paper, identify the property it protects. Write down its assumptions about failures, time, and ownership. Trace one failure through the mechanism. Find the experiment that supports the conclusion. Which difference in your environment would make you test it again?

