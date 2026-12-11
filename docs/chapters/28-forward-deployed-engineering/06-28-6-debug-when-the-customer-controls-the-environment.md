
<a id="sec-28-6"></a>

### 28.6. Debug when the customer controls the environment

Agree on a support procedure before the first incident. Specify who can run commands, where outputs stay, what can leave, how long temporary access lasts and who reviews its removal. If operators cannot grant shell access, give them a short, reviewed probe with expected observations. Have them run it through the same workload identity, proxy and network path. A privileged diagnostic pod may see a different world.

| Observation | Next discriminating check |
|---|---|
| Works on a developer laptop. The installed service times out | Resolve from the workload, inspect chosen address family, route and approved proxy path. Separate connection time from response time |
| TLS fails only at the site | Compare server name, certificate chain, trust store and clock against the approved configuration. Keep verification enabled |
| Login works but reads fail | Compare actual issuer, audience, tenant mapping, scopes and resource policy locally. Never paste bearer tokens into support tickets |
| API returns 200 with an empty page | Read a known permitted synthetic case. Check one unauthorized control, pagination, local timezone and upstream filters |
| The queue is empty but the view is stale | Compare source production position, published position, consumer checkpoint and served revision for the same synthetic change |
| Import works until a large batch | Check request size, proxy timeout, quota, page continuation, retry pattern and commit position at the first missing record |

**Worked incident.** Every dashboard reports successful imports. Night staff see no new cases after midnight. One synthetic case appears in the source at 00:05 local time. Compare the exact range sent by the connector with the source’s documented interpretation. If the connector sends local midnight labeled as UTC on a UTC+7 campus, the lower bound is seven hours too late. Reproduce with cases on both sides of midnight. Convert the intended local day boundaries to instants and use a half-open interval. Replay the missed range safely, then reconcile source and destination IDs. A corrected clock alone does not restore skipped records.

A useful support record contains the affected workflow, time range and zone, permitted evidence, versions, last known good state, first divergent boundary, mitigation, named next owner and next update time. Keep raw identifiers and dumps on site. Send only approved, minimized evidence. A hash of a predictable student identifier can still identify someone.
