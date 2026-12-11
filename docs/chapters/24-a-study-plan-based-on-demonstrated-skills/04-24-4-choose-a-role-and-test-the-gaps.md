
<a id="sec-24-4"></a>

### 24.4. Choose a role and test the gaps

You can finish a book without ever having to decide whether a launch should stop. Use the following map to choose decisions you want to practice. It also shows the limits of this guide. A chapter can explain an action. An independent exercise can show that you can perform it under the conditions you actually tested.

#### What the different responsibilities look like

A customer reports “the integration is broken.” The release reached every Pod, the API returns 200 and the queue is empty. A new mapping silently routes one campus’s tickets to a retired department.

| Perspective | First question | Evidence that matters |
|---|---|---|
| Backend engineering | Where did the wrong decision enter durable state? | Input version, mapping, transaction, output owner and correction path |
| Kubernetes operation | Did the intended configuration reach the serving workloads? | Actual image, configuration revision, endpoints and a request from the affected path |
| DevOps and delivery | How did the change reach users and how can we contain it? | Reviewed change, artifact, effective configuration, exposure history, rollback and missing regression test |
| Site reliability engineering | Who is affected, how quickly is harm accumulating and what prevents recurrence? | Journey-level indicator, affected cohort, budget impact, containment, reconciliation and a tested engineering change |
| Forward deployed engineering | Which step in the customer’s work failed and can the team recover it? | A real example traced with permission, local rules, corrected cases, acceptance by the operator and an updated integration contract |

One engineer may cover several rows. Kubernetes is an operating environment. CI/CD covers integration and delivery practices. DevOps concerns how teams build, release and operate software together. SRE and FDE describe responsibilities whose boundaries vary by organization. In the incident above, scaling the cluster fixes none of the misrouted records.

#### SRE path

Start with a small service you can change. Study [13](#sd-13), [15–18](#sd-15), [20–21](#sd-20) and [27](#ch-27) as you need them. Read [25](#ch-25) if the workload runs on Kubernetes. Use [26](#ch-26) to make a fix safe to release.

1. **Instrument a promise.** Define eligible events, success, measurement point, late outcomes and missing data. Compare a customer-side observation with an internal counter. Demonstrate an incorrect result behind HTTP 200.
2. **Test the limit.** Measure useful capacity with one component unavailable. Force queueing and distinguish offered load, admission, useful completions and dropped work. Keep the recovery curve.
3. **Take a practice shift.** Have someone inject a fault. Record page time, impact, commands, authorizations, status updates and handoff. Show which alarm led to a useful action. Remove or revise one noisy alert.
4. **Earn the next release.** Make a go, hold or contain decision using budget uncertainty and a readiness review. Rehearse restore and rollback. Automate one recurring task and measure the work and risk left behind.
5. **Close the loop.** Replay the incident after the repair. Have someone else recover using the revised runbook. Demonstrate the reduction in user harm, time or manual work, and name one remaining failure mode.

If you have never held a real pager, describe this as a rehearsal. Production duty also involves organizational authority, sustained judgment, access controls, escalation relationships and fatigue. Those require supervised practice in the environment.

#### FDE path

Start by observing a workflow. Use [1](#sd-1), [5](#sd-5), [7](#sd-7), [14](#sd-14), [22](#sd-22) and [28](#ch-28). Add delivery and reliability from [26–27](#ch-26) when the pilot reaches another person. For an AI feature, connect the retrieval project in [23.5](#sec-23-5) to the customer evaluation in Chapter 28.

1. **Discover.** Interview a process owner and a frontline operator. Map one ordinary case and one exception. Identify the source of truth, baseline, wasted effort, local restrictions and who may accept the change.
2. **Build a narrow integration.** Ingest one approved record through a real interface or a documented stand-in. Handle replay, schema change, stale updates and denied access across tenants. Show the operator the result in their workflow.
3. **Deploy under a constraint.** Remove outbound internet, prohibit raw records in logs or change the identity provider. Produce a deployment and diagnostic procedure that still works within the agreed boundary.
4. **Evaluate.** Compare the pilot with the old process on eligible cases, including abandoned ones. Split by site and exception type. Preserve the manual route. Record what would justify stopping the project.
5. **Hand over.** Ask a customer-side operator to deploy, identify a failed case, undo a change and explain what they own. Return one reusable improvement to the shared product. Keep local policy configurable and assign an owner.

A classmate can play an operator for practice. A simulated interview cannot establish genuine demand, authorization or adoption. Report simulated findings separately and obtain real acceptance only through the agreed customer process.

#### If your goal spans backend, SRE, FDE and AI

Use [one two-site project](#ch-29). Build the backend first. Measure a manual baseline before introducing a model. Rehearse one outage and one wrong-but-fresh decision. Release the repair through the same pipeline. Finish with a customer-facing explanation and an engineering review drawn from the same raw evidence.

For a microcontroller or edge AI course, replace the synthetic sender with a real device only after the backend handles replay. Measure local memory, inference time, buffered events and energy if relevant. Keep network recovery and customer outcomes in the assessment. This lets one project exercise several skills without operating extra services just to demonstrate tools.

The time budget earlier in this chapter covers the core route. Use these specialist exercises in place of a project or budget additional time. Pick the skill whose absence would make your next deployment unsafe. Keep the others as references.
