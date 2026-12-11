# System design labs

Start in the `labs` directory. Each topic directory contains implementations in **five languages** (`cpp/`, `java/`, `golang/`, `typescript/`, `python/`) alongside shared `README.md`, fixtures, SQL, and YAML/JSON specs (`23-postgres/` is PostgreSQL-only `plans.sql`). Keep the six blank records in `records/` for your own decisions. Use synthetic data. Keep credentials, deployment evidence and customer records out of source control.

## Multi-language layout (`cpp`, `java`, `golang`, `typescript`, `python`)

Run all five language suites or pick one language with `check_local.sh`:

```sh
bash check_local.sh                # runs python, typescript, golang, cpp, java
bash check_local.sh --lang python
bash check_local.sh --lang typescript
bash check_local.sh --lang golang
bash check_local.sh --lang cpp
bash check_local.sh --lang java
```

Shared language helpers live under `common/` (`common/cpp/`, `common/golang/sqlite/`, `common/java/labcommon/`), with module manifests at `go.mod`, `package.json`, and `tsconfig.json`.

## Chapters 0–24 and Appendix A

Start with a prediction. Save the evidence before reading the worked interpretation. All paths below start in this directory.

| Topic | First exercise (Python) | Other languages (`cpp`, `java`, `golang`, `typescript`) |
|---|---|---|
| [Math](00-math/README.md) | `python3 00-math/python/checks.py` | `00-math/{cpp,java,golang,typescript}/` |
| [Processes and races](04-runtime/README.md) | `python3 04-runtime/python/process_scope.py` & `runtime_lab.py` | `04-runtime/{cpp,java,golang,typescript}/` |
| [Messaging](11-brokers/README.md) | `python3 11-brokers/python/replay.py ledger` | `11-brokers/{cpp,java,golang,typescript}/` |
| [Repair](13-recovery/README.md) | `python3 13-recovery/python/repair_drill.py --out my-recovery` | `13-recovery/{cpp,java,golang,typescript}/` |
| [Optimization](20-benchmark/README.md) | `python3 20-benchmark/python/gate.py 20-benchmark/sample.json` | `20-benchmark/{cpp,java,golang,typescript}/` |

The local suite includes the Python exercises, decision tests and archived benchmark decision. Java, live brokers and fresh timings are separate. Supply your own disposable environment for live runs.

## Two optional database and broker experiments

- [Kafka leader loss](11-brokers/QUORUM.md) runs three local Kafka processes. Predict which topic can still accept a write. Observe both outcomes and verify retained records after rejoin.
- [PostgreSQL plans](23-postgres/README.md) compares generic and custom plans, adds one index and checks ordered results. Use a fresh disposable database. This exercise creates persistent objects.
- The default local suite now also runs [five recovery tests](13-recovery/README.md). An apparent match between two tables can hide a wrong owner.

See [TESTED.md](TESTED.md) for versions and limits. Appendix B of the book links the primary references and gives a check to repeat when versions change.

## Choose a run

| Command | Requirements | What it checks |
|---|---|---|
| `bash check_local.sh` | Linux, Bash, GNU core utilities, Python 3.11+ with SQLite, free loopback sockets | Kubernetes observer tests, local release and reversal, SRE policy, restricted import, two-site HTTP and restore |
| `bash check_metrics.sh` | Above plus matching prometheus and promtool executables on PATH | Rules, dashboard queries on two historical incidents and authenticated live scrapes in three field cases |
| `python3 25-kubernetes/rehearse.py --preflight` | Local Docker Unix socket, kind and kubectl | Checks local prerequisites without creating a cluster |
| `python3 25-kubernetes/rehearse.py` | Passed preflight, image access and local resources | Creates its own disposable cluster, injects two faults, repairs the service, records JSONL evidence and attempts cleanup |

Run the suites independently. A local pass does not imply a live cluster pass. Review `TESTED.md` for the evidence collected with this edition. No command above sends a real page or deploys to a customer environment. The cluster exercise can download images. Keep its evidence file and inspect cleanup if interrupted.

## Start with the work you want to practice

- [25. Kubernetes](25-kubernetes/README.md). Predict the difference between a failing Pod probe and a healthy Deployment with a broken route. Choose either the manual book exercise or the automated run.
- [26. DevOps and CI/CD](26-delivery/README.md). Promote the exact candidate, reject stale approvals and reverse a bad report. The optional repository workflow lives at `.github/workflows/practice.yml`. Preserve hidden files if copying. Configure the practice environment before enabling promotion. The smaller `check.yml` belongs to the separate book exercise.
- [27. SRE](27-sre/README.md). Run `python3 27-sre/rehearse.py --out my-incident`. Make a decision from the observer log before reading the audit. Compare with delayed containment. Use `python3 27-sre/replay_dashboard.py --keep` to examine the same incident with a local Grafana instance.
- [28. FDE](28-fde/README.md). Run `python3 28-fde/rehearse.py --out my-customer`. Inspect the cohort decision and ask another person to perform the handover. The connector uses fixtures, with no real customer access.
- [29. Backend and field operations](29-field/README.md). Run `python3 29-field/rehearse.py --out my-field`. Find the missing restored record. Compare delivery with independent issue labels. Try the manual service or connect Prometheus to a live local endpoint.

Use fresh output directories. Retain negative results. A correct program can recommend holding a rollout. For independent practice, change one assumption and predict the consequence before opening the code.

## Local troubleshooting

A missing command in the optional suites means that check remains open. A blocked loopback socket prevents the real HTTP checks. Run on a development host that permits local sockets. Do not point the scripts at production to work around missing dependencies. No third-party Python package is needed for the local suite.
