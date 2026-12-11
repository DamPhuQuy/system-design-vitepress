
<a id="sec-27-2"></a>

### 27.2. Review production readiness with evidence

A production readiness review (PRR) asks whether someone other than the author can operate the service within its promises. Begin during design while a failure boundary is still cheap to change. Reopen the affected questions after a major migration, new tenant, dependency change or incident. See [Google’s engagement model](https://sre.google/workbook/engagement-model/) and [production readiness reviews](https://sre.google/sre-book/evolving-sre-engagement-model/).

Give the next operator a clean test environment and a limited account. Ask them to perform each action from the record. Capture the command or observation that establishes success.

| Review question | Evidence | Example reason to restrict launch |
|---|---|---|
| Can we see user harm? | External probe, event counts reconciled to durable intents, test page acknowledged, alert path tested during telemetry loss | A failing ingress disappears from the denominator |
| Can we absorb the advertised peak after a credible failure? | Load trace with one failure domain missing, retries included, pool waits and oldest work through recovery | Capacity assumes every zone survives |
| Can we change the service safely? | Small rollout, representative cohort, rollback after a real new-format write, independent check of the result | Old readers reject new rows |
| Can we trust state after recovery? | Isolated restore, working keys, known marker transactions, permissions, reconciled jobs and measured elapsed time | Backup exists but only the absent engineer can decrypt it |
| Can we limit the damage? | Tested admission limit, scoped pause, tenant isolation, revocation and audit trail | The only control stops all campuses or bypasses authorization |
| Can the duty team operate it? | A fresh operator receives a page, identifies the release, contains harm and transfers command without the author | Unowned dependency or an unreachable escalation path |

**Write a decision.** Choose full launch, restricted launch or hold. A restricted launch needs an enforceable exposure limit, a named decision maker, a deadline, exit tests and a plan if the restriction fails. List conditions that block all writes regardless of projected demand. Document who accepts each residual risk and when acceptance expires.

For the opening example, hold the new campus’s writes if recovery and key access are required promises. A read-only catalog preview may be defensible if it cannot allocate seats, disclose private data or worsen the existing recovery risk. To reopen, have another authorized operator recover the keys and restore a representative copy within the agreed limit. Adding on-call names to a calendar cannot repair that dependency.

**Transfer operational responsibility gradually.** During shadowing, the receiving engineer observes a response. During reverse shadowing, the receiver leads while the existing operator watches and can intervene. Transfer pager ownership only after the receiver can handle a routine failure and an ambiguous one. Keep the development team on an escalation path. If demand grows beyond the agreed support capacity, revisit scope, staffing or the service promise.
