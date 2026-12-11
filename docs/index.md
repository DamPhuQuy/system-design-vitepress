# System design

*A practical guide to designing, measuring, and operating backend systems · English edition · December 2026*

At 8 p.m., 3,000 students try to book 100 seats. The API responds in 80 ms. Every dashboard looks healthy. By morning, students have received 112 confirmation emails.

What would you check first? The database may have issued too many seats. A worker may have sent the same email twice. Some students may have canceled before others took their places. Each explanation calls for a different fix.

This book teaches you to tell those cases apart. Start with a promise a user relies on. Work out what must hold, estimate the load, and design a test that could prove you wrong. A single application and a database can be a good answer if you can defend them.

[Backend and cloud foundations](#sd-0) · [Contents](#contents) · [Choose a study path](#sd-24) · [SRE and FDE paths](#sec-24-4) · [Incident labs](#incidents) · [Formula index](#sd-25) · [Sources and lab results](#sd-26) · [Coverage and limits](#sd-27)

### How to use this book

Start with basic programming in one language. Part 0 teaches the systems, backend and cloud skills used in the rest of the book. Most labs run locally. Use a Markdown reader that supports LaTeX math and Mermaid diagrams.

- Pick a starting task in [Chapter 24](#sd-24). The book doubles as a reference. Read only the foundations you need for the task in front of you. A first project needs one read, one contested write and a way to check both.
- If you have 16 weeks, use the [short course](#short-course). For independent practice, work through the longer stages at your own pace. The [readiness problems](#sec-0-18) identify gaps. A fresh incident tests whether you can use what you learned.
- Already maintaining a service? Start with the [Linux and JVM execution path](#runtime-bridge), [partition and lock handoff](#sec-8-7), [overload cascade](#sec-13-8), [global logout](#sec-14-6) or [a hidden incident](#sec-23-10).
- Learn how replication, caching, and queues fail before adding them. You can study sharding, consensus, live media, and regional failover on paper until a project needs them.
- Before each lab, predict the result. If you use an AI assistant, write down what would change your mind before asking for code. Read at least one raw trace, query plan, or stored record yourself.

TủĐề, a student platform for sharing exam papers and booking classes, supplies the running example. Its traffic levels and upgrade sequence are teaching assumptions. Other exercises cover inventory, order processing, chat, and late events. Examples use independent workloads unless the text connects them. Treat prices, targets, and traffic figures as illustrative unless a source or lab result says otherwise.

#### If you are learning to run or deliver a service

Choose one question. Follow the linked route as you need it. The specialist chapters are independent of the short course.

| Question | Start here | Evidence to produce |
|---|---|---|
| Why can a healthy Pod serve a broken application? | [25. Kubernetes](#ch-25) | Diagnose a bad rollout and a broken route independently |
| Can we trace and reverse the exact change that reached users? | [26. DevOps and CI/CD](#ch-26) | Immutable release record, failing check and verified reversal |
| Can another engineer operate this service under pressure? | [27. Site Reliability Engineering](#ch-27) and [18. SLOs](#sd-18) | Launch decision, budget policy, incident handoff and tested repair |
| Will a solution work inside a customer's environment after we leave? | [28. Forward Deployed Engineering](#ch-28) | Workflow baseline, integration contract, pilot decision and independent handover |
| Can a reliable backend still give the customer the wrong result? | [29. Two-site field project](#ch-29) | Separate delivery, prediction quality and operational outcomes |

### Start with a failure you need to explain

For sources, version assumptions and the limits of the experiments, see [the verification guide](#verification-map). The optional [PostgreSQL investigation](#sec-23-7) and [three-node Kafka lab](#sec-11-10) both run locally.

| Question | Read | Try in the companion |
|---|---|---|
| Which equation fits the decision? | [Formula index](#sd-25), [30 worked cases](#math-map), [operational calculations](#operating-math) | Change an input in `00-math` and predict where the answer stops being valid |
| Why did two callers get the last seat? | [Process and thread scope](#process-scope), [transactions](#sd-7), [concurrency tests](#sd-19) | Force the interleaving in `04-runtime` and move the writers across a process boundary |
| Can an interrupted worker repeat a payment? | [RabbitMQ](#sec-11-6), [Kafka](#sec-11-7), [choice](#sec-11-8), [replay](#sec-11-9), [leader loss](#sec-11-10) | Compare progress with committed effects in `11-brokers` |
| When is it safe to reopen writes? | [Selective recovery](#sec-13-9), [incident practice](#sec-27-8) | Interrupt a repair in `13-recovery` and reconcile by key |
| Did the optimization help users? | [Profile and retest](#sec-20-6), [release decision](#sd-21) | Recompute the decision in `20-benchmark` and test a workload where it fails |

Use the [role guide](#sec-24-4) to decide what to defer. The book includes introductory examples inline. The [SystemDesign_Labs.zip](https://chatgpt.com/library?file_id=libfile_c251df47bb308191852fed5a10dbc66b&account_id=personal) companion contains these exercises, the operations rehearsals, a GitHub Actions workflow, alert rules, a Grafana dashboard and six blank work records for Chapters 25–29. Read its README before running a scenario. If you want an independent diagnosis, make your predictions before the full suite prints the outcomes.

| From the extracted archive root | What runs |
|---|---|
| `bash check_local.sh` | Local tests on Linux with Python 3.11+, Bash, GNU utilities and loopback access. Includes a real HTTP service, SQLite recovery and offline cluster checks |
| `bash check_metrics.sh` | Optional Prometheus and promtool checks. Exercises alerts, dashboard queries and authenticated scrapes |
| [Kubernetes rehearsal](#sec-25-7) | Optional disposable kind cluster on a local Docker engine |
| [Field investigation](#sec-29-7) | Keep evidence, challenge the release decision and demonstrate what the tests miss |

The suites never deploy into a customer account. [Appendix B](#ops-evidence) records what ran during preparation and the remaining limits.

### What the sources establish

| Question | Where to look |
|---|---|
| Which qualities might we miss? | [ISO/IEC 25010:2023](https://www.iso.org/standard/78176.html) covers product quality. [ISO/IEC 25019:2023](https://www.iso.org/standard/78177.html) considers outcomes in a particular context of use. |
| Who needs to understand the design? | [ISO/IEC/IEEE 42010:2022](https://www.iso.org/standard/74393.html) connects stakeholders and concerns to architectural views. |
| What if two goals conflict? | The exercises adapt [SEI’s Architecture Tradeoff Analysis Method](https://sei.cmu.edu/library/the-architecture-tradeoff-analysis-method/) for individual study. |
| Which foundations matter? | [IEEE SWEBOK v4](https://www.computer.org/education/bodies-of-knowledge/software-engineering) and [CS2023](https://csed.acm.org/wp-content/uploads/2025/11/CS2023-Report.htm) inform the coverage of software engineering, systems, data, networking, and testing. |
| What does a component guarantee? | Consult the cited protocol specifications and research papers. Check the documentation for your implementation and version. |
| How should we operate it? | Compare [Google SRE](https://sre.google/workbook/table-of-contents/) with the architecture guides from [AWS](https://docs.aws.amazon.com/wellarchitected/latest/framework/welcome.html), [Azure](https://learn.microsoft.com/en-us/azure/well-architected/pillars), and [Google Cloud](https://cloud.google.com/architecture/framework). Test their advice on your workload. |

The ISO discussion draws on public scope descriptions and the explanatory material cited in Chapter 1. The examples and grading criteria are teaching choices. This guide makes no claim of formal conformance.

When you see a number, ask what kind of claim it supports. A count of work in and out must balance. Little’s law relates averages under stated conditions. An M/M/1 percentile follows from a specific model. A CPU target is an operating choice. A benchmark describes a particular run. Each calls for different evidence.

<a id="contents"></a>

### Book contents


**Before Chapter 1**

- [0. Backend and cloud foundations, with a guide to all 18 lessons](#sd-0)
- [Integrated booking lab](#sec-0-16) · [Deployment exercise](#sec-0-17) · [Readiness problems and preparation schedule](#sec-0-18)

**Requirements and capacity**

- [1. What can a user rely on?](#sd-1)
- [2. Estimate CPU, memory, storage, and bandwidth](#sd-2)
- [3. Why requests slow down before capacity runs out](#sd-3)

**Networks and application design**

- [4. From a click to the last byte](#sd-4)
- [5. API contracts and module boundaries](#sd-5)
- [6. Load balancing, routing, and live deployments](#sd-6)

**Data and background work**

- [7. From query performance to transaction correctness](#sd-7)
- [8. Replication, consistency, and consensus](#sd-8)
- [9. Partitioning, sharding, and live data migration](#sd-9)
- [10. When can a cache or CDN reuse an answer?](#sd-10)
- [11. Queues, background jobs and safe replay](#sd-11)
- [12. File delivery, video, real-time communication and search](#sd-12)

**Reliability and security**

- [13. Handling overload and recovering lost data](#sd-13)
- [14. Protecting data and releasing changes on a live system](#sd-14)

**Observability and operations**

- [15. Trace a request from the browser to the database](#sd-15)
- [16. Write PromQL queries and check your dashboards](#sd-16)
- [17. Grafana, incident diagnosis and the cost of telemetry](#sd-17)
- [18. Service objectives and on-call decisions](#sd-18)

**Testing and performance**

- [19. Testing correctness under concurrency and partial failure](#sd-19)
- [20. Design a benchmark and interpret the results](#sd-20)
- [21. Using load tests to make a release decision](#sd-21)

**Design decisions and practice**

- [22. Choose a design under cost and regional constraints](#sd-22)
- [23. Design projects and practice problems](#sd-23)
- [23.7–23.11. Five incident investigations](#incidents)
- [24. A study plan based on demonstrated skills](#sd-24)

**Operating and delivering software**

- [24.4. Choose a role and test the gaps](#sec-24-4)
- [25. Kubernetes for backend engineers](#ch-25)
- [26. DevOps and CI/CD. Follow a change into production](#ch-26)
- [27. Site reliability engineering in practice](#ch-27)
- [28. Forward deployed engineering](#ch-28)
- [29. Field project. Operate a service at two customer sites](#ch-29)

**Reference**

- [Appendix A. Formula index](#sd-25)
- [Appendix B. Reading list and lab evidence](#sd-26)
- [Appendix C. Coverage, limits, and the original slides](#sd-27)
- [Appendix D. Incident reviews and simulator source](#sd-28)
