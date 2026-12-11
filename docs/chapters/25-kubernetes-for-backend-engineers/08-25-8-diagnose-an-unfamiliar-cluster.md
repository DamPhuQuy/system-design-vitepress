
<a id="sec-25-8"></a>

### 25.8. Diagnose an unfamiliar cluster

Start with the affected user, route, first bad time and last known good release. Check your identity, context and namespace. Capture the current object, desired generation, observed generation where available, conditions, events and previous container logs before restarting anything. Events expire. Logs and descriptions can contain confidential configuration. Redact evidence before sharing it.

| Symptom | First observation | Competing explanations and next action |
|---|---|---|
| Pod stays Pending | Pod conditions, assigned node and events | Unscheduled suggests requests, taints, affinity or volumes. An assigned Pod may still wait for a pull or mount |
| ImagePullBackOff | Exact image reference, registry response and node access | Distinguish missing digest, denied credentials and unreachable registry. Repeated restarts add little evidence |
| CrashLoopBackOff | Previous logs, termination reason, exit status and probe events | The backoff describes repeated failure. Check startup configuration, memory and liveness before changing limits |
| Ready replicas, no traffic | Call from the affected identity. Inspect Service selectors and every EndpointSlice | Compare Pod address, Service address and public route. A local tunnel misses parts of this path |
| Latency rises after scaling | Per-Pod requests, CPU throttling, active connections, pool wait and downstream errors | Long-lived connection skew, cold caches and database contention need different remedies |
| Node drain stalls | Eviction denial, PDB status, Pending replacements and attachment events | Restore spare capacity or fix placement. Forcing eviction can remove the last usable copy |

In an authorized test context, `kubectl describe pod NAME` exposes conditions and recent events. `kubectl logs NAME -c CONTAINER --previous` can retrieve the previous terminated instance's output when available. `kubectl auth can-i get pods` checks a specific permission for the active identity. Record the namespace explicitly. Use the [application debugging guide](https://kubernetes.io/docs/tasks/debug/debug-application/) to choose deeper checks.

**Handoff exercise.** A customer allows read-only access to one namespace. A deployment stalled during a node upgrade. You cannot read node objects, list cluster roles or install an agent. Request the smallest missing observation from the platform owner. A useful handoff includes the affected operation, UTC interval, namespace, revision, redacted Pod event, suspected placement or disruption constraint, alternative explanation and a safe verification step. Never ask for broad administrator access just to collect one condition.

**Ready to operate this workload?** Give another engineer the intended topology, resource and connection budgets, health contracts, allowed identities, release digest, rollback limits and restore evidence. Ask them to change only the Service port or one placement rule in a disposable copy. Diagnose the failure from user evidence without seeing the edit. Then explain which promise the cluster still cannot keep and what simpler deployment you would choose if the workload shrank.

[Chapter 25 overview](#ch-25) · [Role paths](#sec-24-4) · [Contents](#contents)
