
<a id="sec-25-2"></a>

### 25.2. Follow a release through the control plane

The **control plane** records desired state and coordinates changes. The **data plane** runs workloads and carries their traffic. Several independent actors reconcile observations with intent. A successful API write means the server accepted that change. The following work may still fail.

Suppose you apply a Deployment requesting two copies of a booking API.

1. The API server authenticates the caller, checks authorization, runs applicable admission and validation, and persists accepted state in the cluster store, usually etcd. An admission policy can reject the image or change the submitted Pod specification. Inspect the stored object.
2. The Deployment controller manages ReplicaSets. A ReplicaSet controller creates Pods to reach its count. A changed Pod template normally starts a new revision. Changing the replica count alone does not.
3. The scheduler considers eligible nodes and binds an unscheduled Pod to one. It checks requested resources, placement constraints and applicable storage constraints. It cannot create missing capacity by itself.
4. The kubelet on the chosen node coordinates volumes, networking and the container runtime. Image pulls, mounts and startup can fail after successful placement.
5. The kubelet reports conditions and probe results. Controllers update status. EndpointSlice reconciliation and routing components propagate eligible backend changes. External load balancers may need more time.
6. A client performs a real operation. Only here can you test its access, timing and business outcome together.

A controller can retry after a crash because it reads durable desired state and observes what already exists. Write operational automation the same way. If a deploy command times out, inspect the stored template, generation, image digest and rollout before retrying.

| What failed? | What may keep working? | What needs attention? |
|---|---|---|
| API server is unreachable | Existing containers and previously installed routes may continue | New changes, status, scheduling and discovery updates may stall. Test user traffic independently |
| Container exits | Other containers or replicas can still serve | Kubelet may restart it inside the same Pod. Check previous logs and restart count |
| Node becomes isolated | The old process may still run while the control plane cannot reach it | Replacement can take time. Fence sensitive writes as in [8.7](#sec-8-7) |
| Entire cluster is lost | Independently hosted data may survive | Reconstruct identity, configuration, routes, workloads and storage attachments. Verify data separately |

A Pod has a unique identity for its lifetime. A replacement can have a new IP and UID even if a familiar name returns. Containers in one Pod share the network namespace and can share selected volumes. Use that coupling for components that really must move together. An API and an independently scaled ingestion worker usually deserve separate workloads.

**Choose a controller by what must survive replacement.**

| Requirement | Common choice | Responsibility left to the application or operator |
|---|---|---|
| Interchangeable long-running API or worker | Deployment | External state, clean shutdown and compatibility during mixed versions |
| Stable per-member identity and storage | StatefulSet with appropriate volumes | Membership, replication, fencing, failover and restore |
| Finite work, possibly scheduled | Job or CronJob | Idempotency, missed runs, deadlines and duplicate execution |
| One node-local agent on eligible nodes | DaemonSet | Resource overhead on each node and the scope of host access |

An application requests storage through a PersistentVolumeClaim (PVC). A matching PersistentVolume represents backing storage. A StorageClass can describe dynamic provisioning. Check access mode, volume topology, attachment time and reclaim policy. A replacement Pod can wait for a disk in an unavailable zone. A policy that deletes backing storage after claim release can turn cleanup into data loss. Test restoration into a separate claim. A copy of cluster metadata alone cannot restore the database files.

See [cluster architecture](https://kubernetes.io/docs/concepts/architecture/), [workload controllers](https://kubernetes.io/docs/concepts/workloads/controllers/) and [persistent volumes](https://kubernetes.io/docs/concepts/storage/persistent-volumes/).
