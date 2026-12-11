### What the main course labs verified

These results come from the work behind the original edition. The English edition retains those measurements.

- Chapter 3 includes a Python simulation and 20 paired runs. The socket lab exercised complete and truncated frames.
- PostgreSQL 16.2 tests covered query plans, competing bookings, write skew in two sessions, and lease generations. A primary and asynchronous standby on one host demonstrated the gap between flushing and replay. That setup shares a host failure domain.
- Redis 6.2.14 reproduced recovery of a pending Streams message.
- Histogram, counter-reset, and SLO rule tests in Chapters 16 and 18 passed with `promtool test rules` in the 2.53 and 3.5 series. The histogram exercise includes an intentional failure. A query that runs against an empty database still needs real labels and values checked.
- Chapter 21 reports a local Python fixture and k6 runs. In the probe exercise, stopping only the fixture left the good count at 13, raised the bad count from 0 to 12, and left scrape health at 1.

Other configurations are teaching examples. The full JVM, Collector, Grafana, Loki, and Tempo deployment, multi-host failover, regional recovery, and a live TủĐề installation remain unverified. Local tests establish no production capacity figure. Building a consensus protocol, running a carrier network, tuning kernels in depth, and training distributed models require further study.

