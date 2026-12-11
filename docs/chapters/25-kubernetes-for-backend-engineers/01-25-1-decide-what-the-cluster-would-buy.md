
<a id="sec-25-1"></a>

### 25.1. Decide what the cluster would buy

On one VPS, Compose can run a proxy, a backend and a worker. If the whole host disappears, a scheduler on that host disappears too. A single-node Kubernetes lab helps you learn the API. Your availability estimate still includes that host.

Consider Kubernetes when several workloads need placement across nodes, supervised replacement, a shared deployment interface or enforceable workload policy. Compare it with a managed container service and ordinary VMs. Price worker capacity during upgrades, control-plane charges where applicable, storage, network entry, telemetry and engineering time. Identify who will recover a failed cluster upgrade. If nobody owns that work, keep the simpler deployment or delegate more operations to a provider.

A team migrating a Spring API can leave PostgreSQL on its existing managed service. First verify that any instance can handle the next request, that shutdown releases work safely and that new replicas cannot exhaust the database. Run the same user transaction before and after the move. If the migration only fixes deployment inconsistency, report that benefit. A latency improvement needs separate evidence.
