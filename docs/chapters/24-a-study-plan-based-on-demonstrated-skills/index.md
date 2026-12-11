
<a id="sd-24"></a>

## 24. A study plan based on demonstrated skills

Foundation review · [0.18](#sec-0-18)

[Contents](#contents) · [24.1](#sec-24-1) · [24.2](#sec-24-2) · [24.3](#sec-24-3) · [Role paths](#sec-24-4) · [Formulas](#sd-25) · [Worked cases](#math-map)

Choose the next task by what you can demonstrate. A student who can deploy a service but cannot explain a lost write needs a different week from someone who understands transactions but has never inspected a running process.

**Start with one stack.** Use a language you can debug, one relational database and a local load generator. Spring Boot and PostgreSQL are a good fit for the JVM exercises. If you use Go, choose the equivalent questions about goroutines, blocking calls, scheduler delay, heap and process memory. You can begin without writing C or C++. When a symptom crosses into the kernel or runtime, follow that specific path until you can explain the observation.

Keep one repository. Use disposable data, bound the load and rehearse cleanup. If a laptop runs the generator and service together, report that shared limit. A local race can establish a correctness bug even when the machine cannot establish production throughput.

#### Pick an entry point in one sitting

Close the book and try the first task below that you have never done independently. Use manuals for syntax. If you need the solution to decide what to measure, start there.

| Can you do this on an unfamiliar example? | If you get stuck | Defer for now |
|---|---|---|
| Write an endpoint, inspect its listening socket, issue a request and find its committed row | Stage A and the relevant [Part 0 lessons](#sd-0) | Cloud products and replication |
| Show two conflicting writes and enforce a rule under contention | Stage B | Sharding and distributed locks |
| Explain where p99 went using client evidence and one independent server signal | Stage C | A second framework or a larger monitoring stack |
| Recover from a lost reply, duplicate delivery and a failed dependency | Stage D | Regional failover and cluster automation |
| Defend who may still write or read during a partition | Stage E | Implementing consensus |
| Diagnose an unfamiliar incident, reverse the fix and reproduce the symptom | Stage F | Adding another technology without a concrete constraint |

#### A path for sustained practice

These hour ranges are planning estimates for focused practice. They are teaching choices, with no claim that elapsed time predicts proficiency. Skip work you can demonstrate. Repeat a stage if the changed case breaks your explanation. The work products below double as the project portfolio, so keep them small and reproducible.

| Stage | Focused hours | Build and observe | Change the case before advancing |
|---|---:|---|---|
| A. One request | 30–50 | Trace a request from socket to handler, SQL and response. Record process, identity, bytes and elapsed time. Use 0.1–0.10 selectively and 4–5 | Break DNS, then database authorization. Show why the failures appear in different logs |
| B. One contested write | 30–50 | Define an invariant, race two sessions, enforce it in storage and test retry after an uncertain commit. Use 1, 7, 19 and 0.16 | Replace a single seat with a per-tenant quota across rows. Explain whether the same constraint suffices |
| C. One measured limit | 40–70 | Estimate demand, generate arrivals independently of completions, track dropped starts and attribute waits. Use 2–3, 15, 20–21 and one runtime from 0.4 | Change key skew while holding total rate fixed. Predict which resource queues first. Try [the hidden incident](#sec-23-10) |
| D. One recoverable service | 35–60 | Add one replayable job, a user SLO, bounded calls, a tested restore and a reversible release. Use 6, 11, 13, 14, 16–18 and 0.11–0.12 as needed | Interrupt delivery after its effect, then slow the dependency during recovery. Measure duplicate effects, useful throughput and drain time |
| E. One distributed decision | 35–60 | Draw write authority, freshness and access rules across two failure domains. Exercise [8.7](#sec-8-7), [13.8](#sec-13-8) and [14.6](#sec-14-6). Price the design with 0.13–0.14 and 22 | Isolate one side while an administrator revokes access. Explain exactly what still succeeds, what stops and what must be reconciled |
| F. Independent investigations | 40–80 | Diagnose a database incident, one runtime incident and one concurrency incident in [23.7–23.9](#sec-23-7). Reproduce at least one in your own service | Have another person change one constraint, or use the compound incident in 23.10. Defend a mitigation and show its residual risk |

The full route above budgets **210–370 focused hours**. At eight hours per week that is roughly 27–47 weeks, rounding up. Add time for missing programming skills, setup, breaks and repeated attempts. At four hours a week, reduce simultaneous topics. Preserve the time spent reproducing failures. A learner who already passes A and B can budget the remaining stages separately.

**When to open a specialist chapter.** Read 9 when a key or migration limits the design. Open 10 when a measured read path would benefit from reuse and you can define freshness. Use 12 for a media, search or live communication requirement. Learn Terraform once you must reproduce an environment and review its changes. A short decision record is enough for one trade-off. Study a formal architecture review when several stakeholders have conflicting quality goals. Keep an explicit list of topics you deferred and the evidence that would bring each back.

<a id="short-course"></a>

#### If you have exactly 16 weeks

At six to eight hours per week you have 96–128 hours. Use that time to complete one small service and defend its limits. The following route assumes you can already implement a basic endpoint. If that takes several weeks, move the later blocks back. Do not compress the fault experiments into reading assignments.

| Weeks | One outcome | Demonstration |
|---|---|---|
| 1–3 | A read and a contested write with explicit promises | Trace one request, show one invalid success and fix the invariant |
| 4–6 | A reproducible workload | Keep input distribution, client counts, query plan and a capacity estimate with units |
| 7–9 | A diagnosed bottleneck | Distinguish two causes of the same symptom. Change one variable and repeat the baseline |
| 10–12 | A bounded failure | Drop a reply, replay a job, cap retries and restore isolated data |
| 13–14 | One specialization | Choose PostgreSQL I/O, JVM native memory or contention. Run one incident without the answer key |
| 15–16 | A defense under changed conditions | Repeat on a new workload. Submit a timeline, evidence, decision, rollback test and remaining unknowns |

After week 16, label each claim **observed**, **predicted** or **unknown**. For example, a successful local restore supports a claim about that dataset and environment. Regional recovery remains unknown. Re-enter the longer route at the first unverified stage.

#### How to study without mistaking recognition for skill

A worked example is useful on the first attempt. On the second, hide the diagnosis and keep the raw observations. On the third, change the workload or failure order. The distinction between immediate performance and durable learning is discussed by [Soderstrom and Bjork](https://pubmed.ncbi.nlm.nih.gov/25910388/). The [IES practice guide](https://ies.ed.gov/ncee/WWC/PracticeGuide/1) reviews spacing, retrieval and alternating examples with problem solving. The intervals below are suggestions.

1. **Today.** Before executing a command, write two plausible causes. For each, name an observation you expect and one that would weaken it. Save a timestamped prediction.
2. **After the run.** Keep raw data, including errors and missing observations. Explain the first divergence from your prediction. Restore the baseline when safe. If the symptom persists, report the confounder.
3. **Two days later.** Start with an empty diagram. Reconstruct the causal sequence and the smallest discriminating experiment. Consult documentation for command syntax. Record any hint that supplied the diagnosis.
4. **A week later.** Change the domain, input distribution or failure order. Predict what transfers and what breaks. Ask a peer to challenge the claim, or run a fresh hidden scenario. Mark independent success only if the new evidence supports your explanation.
5. **A month later.** Revisit one failed investigation. Rebuild it from the issue description and your runbook. Remove a step that supplied no useful information, or explain why every step matters.

If you use AI, ask it to play the operator and reveal one requested observation at a time. Save your hypothesis before requesting the next observation. Separate invented incident data from measured results. Ask for a critique after you commit to a diagnosis. An explanation you recognize immediately can still be difficult to reconstruct tomorrow.

**When to move on.** Use the levels below per skill. A strong result in sizing cannot compensate for a broken access rule. Repeat only the weak skill and its dependencies.

| Level | Evidence | Next step |
|---|---|---|
| Guided | You can reproduce a supplied result with the instructions open | Remove the diagnosis and rerun |
| Independent | You chose the measurement, rejected a competing explanation and verified a fix | Change one input or fault order |
| Transfer | You predicted the changed outcome on a fresh case, or revised the explanation using evidence, then reproduced it | Document where the conclusion stops applying |
| Unresolved | An invariant fails, the measurement omits failed work, or a rollback leaves unknown state | Contain harm, repair the evidence and repeat |

A case can end with “insufficient evidence.” Give the narrowest conclusion the data supports and specify the next measurement. That is sound diagnosis. Keep the underlying skill open until you can demonstrate it.

<a id="partner-transfer"></a>

#### A fresh design problem

A warehouse catalog receives 500 updates/s at peak. A partner disconnects for eight minutes. On return it accepts 800 attempts/s. Repeats consume 10% without making progress. Clear the backlog within 15 minutes while new traffic stays constant. Support deletes, per-tenant audits, and two simultaneous releases.

Submit a context view, failure timeline, feasibility estimate, two alternatives, an alert with a missing-data test, migration plan, and rollback. Work through the numbers before reading on.

**Solution.** Assume constant rates, no preexisting queue and a target of clearing all backlog, including arrivals during recovery. The outage leaves 240,000 updates. Useful capacity is 720/s, so the queue shrinks by 220/s. Processing every update separately takes about 1,091 seconds even at sustained capacity, beyond the 900-second limit. You need about 766.67 useful completions/s, or at least 852 whole attempts/s at the same retry share. If only final state matters, coalesce by key while retaining versions, deletion markers, and required audit history. If the partner needs every event, coalescing breaks the contract. If the target covers only the outage cohort, strict FIFO could retire those 240,000 in about 333.3 seconds at 720/s while roughly 166,667 fresh updates accumulate. State which finish line the customer measures.

**Change the boundary.** Could throttling meet the deadline? At 720 useful updates/s, admitting at most $720-240000/900$ or about 453.33 new updates/s would empty the local queue on time in this fluid model. Roughly 42,000 updates would still be waiting upstream. If the promise starts at the warehouse, that solution fails.

Now put half the updates on one key, interrupt the worker after the partner commits and let a second release take over. Predict the effect of lock contention on the useful rate. Test with the same arrival schedule and a stable event identity. Require conditional version checks at the destination so an obsolete writer cannot undo a delete. Compare a source snapshot plus subsequent events against independent partner receipts, including tombstones. Pause ambiguous effects on conflict. At zero or negative spare capacity the backlog cannot drain. Contain fresh load or increase verified capacity while preserving safe progress. Pausing all replay solely because the queue is growing would make that deficit worse. Reopen in steps only when the evidence agrees and the measured rate supports the remaining deadline. Explain what you would do if the partner could neither deduplicate nor report outcomes. See [11.9](#sec-11-9), [13.9](#sec-13-9) and [20.6](#sec-20-6).

#### Final incident exercise

A warehouse write invokes a partner that bills once per accepted update. Your service loses the reply, restores yesterday’s local inbox and replays the queue. Two workers running different releases now see the same event. The partner retains idempotency keys for 24 hours. The oldest message is 30 hours old. The release dashboard shows higher throughput and lower lag.

Before reading the answer, draw the two histories compatible with the lost reply. Specify a stop condition, a reconciliation query, an experiment and the evidence needed to resume. Explain why a shared JVM lock, a fresh Kafka group or a positive RabbitMQ confirm cannot resolve the ambiguity.

**Review your decision.** The partner could have billed before the reply disappeared, or the request could have failed before acceptance. Both histories fit the local evidence. Pause affected sends, fence obsolete writers and preserve IDs, versions, checkpoint positions and receipts. A restored inbox can forget completed work. An expired key may permit another charge. Join the original eligible events to independent partner records by tenant and stable operation ID. Compare payload hashes and count effects per ID. Include missing matches in both directions. A missing receipt proves absence only if the source is complete through the cutoff.

Quarantine uncertain outcomes for partner or owner review. Record any approved compensation separately. In a disposable environment, repeat the benchmark with a delayed reply, old replay and overlapping releases. Measure distinct correct timely updates, duplicate charges, unresolved cases, oldest age and clearance time. Stage resumption for verified cohorts with a tested duplicate guard. Stop on a conflicting effect. If the partner offers neither outcome lookup nor a durable deduplication contract, an automatic retry cannot guarantee one charge. State the residual risk and the decision owner.
