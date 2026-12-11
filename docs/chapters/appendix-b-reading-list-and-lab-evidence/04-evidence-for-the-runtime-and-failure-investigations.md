### Evidence for the runtime and failure investigations

This table describes the scope of testing. The incident reviews in Appendix D contain results that can give away the diagnoses.

| Section | Checked locally | Still to verify in your environment |
|---|---|---|
| [0.4 JVM](#runtime-bridge) | OpenJDK 21 carrier probe with one and two carriers. In one run the free, held and shared modes delayed the probe by 1, 800 and 800 ms with one carrier, then 1, 1 and 800 ms with two | JDK 24+ predictions follow JEP 491. The WebFlux and Vert.x route experiments were not run |
| [8.7](#sec-8-7) | PostgreSQL 16.2 sessions exercised a stale write, rollback, a missing fence and a lock timeout | No actual multi-region partition or consensus cluster |
| [13.8](#sec-13-8) | Ran the deterministic Python model for four overload policies | A deployed breaker, real retry timing and traffic recovery need a service test |
| [13.9](#sec-13-9) | Ran the offline SQLite selective-repair drill, including changed-preimage rejection, pre-commit rollback, lost-reply replay and comparison with a preserved copy of the same source history | No production repair authorization, WORM evidence store, multi-writer database or external provider was exercised |
| [14.6](#sec-14-6) and [23.11](#sec-23-11) | Worked policies, calculations and failure histories | No live identity provider, regional logout, payment or export drill |
| [23.7](#sec-23-7) | Executed the PostgreSQL plans and changed data distribution on PostgreSQL 16.2 with 16 MiB shared buffers on a memory-backed filesystem | The device counters in the brief are illustrative. No physical volume saturation or live migration was measured |
| [23.8](#sec-23-8) | Compiled and ran the JNI fixture, controls and repair on Linux with OpenJDK 21. Read process mappings and in-process Native Memory Tracking | External diagnostic attachment was unavailable in this environment. No production profiling or memory-limit failure was attempted |
| [23.9](#sec-23-9) | Ran the original and corrected Python/SQLite trials, including scheduled 5/s and 500/s workloads and a forced interleaving | Scheduled arrivals differ from achieved throughput. No multi-host correctness claim |
| [23.10](#sec-23-10) | Exercised baseline, each single constraint, interventions and a compound case | Local threaded timing model with artificial service time. No production capacity claim |

