
<a id="sec-25-5"></a>

### 25.5. Define startup, serving and shutdown contracts

| Signal | Decision | Bad design to test |
|---|---|---|
| Startup probe | Delay liveness and readiness checks until initialization succeeds | A short threshold restarts every cold instance during cache loading |
| Readiness probe | Decide whether this Pod should receive ordinary new traffic | An optional analytics outage withdraws the entire booking fleet |
| Liveness probe | Restart a container after sustained failure to make progress | Database slowness triggers a fleet restart and a connection storm |
| External user check | Test the actual route and result | A static health response hides broken authorization or a failed write |

For slow startup, use observed cold-start distributions and an explicit failure budget. The product of probe period and failure threshold gives a rough scale. Probe start timing, timeout and scheduling affect the result. A successful probe also needs to propagate through routing. Measure from creation to first correct user response.

During termination, endpoint updates and local shutdown can overlap. The Pod grace period includes the ordinary `preStop` hook. The runtime normally asks the process to terminate and can force it to stop after grace expires. Ensure the application receives the signal, stops acquiring new jobs, finishes or relinquishes work safely and exits. Keep enough time for routing propagation and bounded drain. A fixed sleep is a hypothesis about timing. Check the last newly routed request and the last successful completion under load. Long sessions need reconnect and resume. In-flight writes need the same lost-reply handling as [0.16](#sec-0-16).

A Deployment can declare progress overdue without automatically restoring the previous revision. Decide who stops promotion, who owns rollback and which user signals authorize resumption. If a delivery controller continuously reconciles from Git, repair the desired state there too. Otherwise it may reapply the broken revision after an operator intervenes.

See [probe behavior](https://kubernetes.io/docs/tasks/configure-pod-container/configure-liveness-readiness-startup-probes/), [Pod termination](https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/) and [Deployment revisions](https://kubernetes.io/docs/concepts/workloads/controllers/deployment/).
