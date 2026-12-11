
<a id="sec-26-5"></a>

### 26.5. Choose who applies changes and who repairs drift

A deployment job can push an approved change directly to a target. This is often enough for one host. It needs scoped access and a way to determine whether a remote operation finished when the job lost its connection.

In a pull-based GitOps design, a controller reads versioned desired state, observes the target and reconciles differences. [OpenGitOps](https://opengitops.dev/) describes the underlying principles. Argo CD and Flux are common Kubernetes implementations. A Git repository alone gives history. A controller supplies continuing observation and repair. Credentials and operational risk move toward that controller. Scope its access to the environments and resource types it should manage.

**Follow one promotion.** A trusted build publishes digest D. A configuration change selects D for staging. The controller applies that revision. A separate check records which digest served the test and whether the result matched. A reviewed production change then selects the same D with production configuration. Observe controller synchronization, workload health and user outcomes separately. Revert the desired revision to restore a compatible predecessor. If reconciliation is suspended or blocked, verify that the target actually follows.

**Incident exercise.** During a bad release, an operator scales workers to zero by hand. They return a minute later. List every writer of the replica count, including any autoscaler. Determine which writer acted from audit history. Coordinate a temporary stop through the owning mechanism. If emergency access is necessary, record scope, owner and expiry. Update desired state before resuming reconciliation. Verify no work escaped during the interval. Test this in a disposable environment. For one implementation, check [Argo CD automatic sync, pruning and self-healing](https://argo-cd.readthedocs.io/en/stable/user-guide/auto_sync/). Each behavior depends on configuration.

**Infrastructure changes.** Let one mechanism own each field. Terraform might create the cluster and database while a workload controller owns deployment images and an autoscaler owns replica count. Follow the [plan and state exercise](#sec-0-12). Separate read-only planning from privileged apply where feasible, and protect both jobs because plans and state can contain sensitive data. Require a fresh review if the approved target, plan or assumptions change. After a partial apply, inspect real resources, reconcile state and plan the remaining change. Reverting a source file cannot restore deleted records.

**Lost deployment reply.** Simulate a timeout immediately after the target switches versions. Before retrying, read actual revision, rollout history, migration status and the last completed user check. Distinguish a failed request from an accepted operation still running. A retry that launches another backfill or changes traffic twice may do more harm than the original timeout.
