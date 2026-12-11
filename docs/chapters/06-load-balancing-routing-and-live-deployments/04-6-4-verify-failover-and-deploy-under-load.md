
<a id="sec-6-4"></a>

### 6.4. Verify failover and deploy under load

For Pod termination, deployment headroom and a deliberately broken Service, see [Chapter 25](#ch-25).

On **one VPS**, keep Nginx, the app, and the database together if measurements support it. Separate public and internal ports. Limit worker CPU and memory to protect the database. Back up off the host and test restoration. Document that host failure stops the service.

With **two VPSs**, putting Nginx, an app, and PostgreSQL on the first and another app or worker on the second can isolate background work. Losing the first still removes ingress and the write authority. To promise survival of either failure, draw one row per failed host. Trace the remaining paths through DNS, the balancer, application, database, files, and sessions.

Across **multiple failure domains**, clients must still reach a working entry point after a managed balancer or one member of a redundant pair fails. A movable virtual IP needs network or provider support and a way to prevent conflicting ownership. Multiple DNS addresses rely on caches and client reselection. Anycast uses network routing to reach one of several sites advertising the same address, often through an edge provider. Existing TCP sessions may break in all these designs. Measure recovery with a user transaction.

#### Spare capacity after a failure

Let each identical node sustain $q$ requests/s after allowing operational headroom. With peak demand $P$ and tolerance for $f$ failed nodes, the minimum count is $n=\lceil P/q\rceil+f$. For loss of a whole zone, test every zone $z$ against $\sum_{i\notin z} q_i \ge P$. Both checks assume divisible traffic and enough surviving shared capacity.

At 900 requests/s and 350 per node, four nodes tolerate one lost node. With two nodes in each of two zones, losing a zone leaves only 700 requests/s. Serving the full peak after either zone fails requires at least three nodes in **each** zone. This checks capacity once rerouting succeeds. Requests in flight can still fail during detection and cutover.

#### Autoscaling and startup delay

Suppose average demand per replica is $m$, the target is $m^*$ in the same units, and demand divides roughly evenly as replica count changes. Starting from $n$ replicas, estimate $n'=\lceil n m/m^*\rceil$. Four identical nodes averaging 75% CPU with a 50% target suggest six nodes if CPU tracks demand. A database bottleneck can leave app CPU low while users wait.

Cap replicas against the database connection budget, monitor queue age and startup time, and use a stabilization window to avoid oscillation. If enrollment opens at midnight, provision ahead of time. A shortfall of 200 requests/s for 90 seconds can leave 18,000 requests waiting if you accept all arrivals and none cancel.

For a Kubernetes Horizontal Pod Autoscaler targeting CPU utilization relative to requested resources, the denominator comes from Pod CPU requests. Substituting whole-host CPU changes the calculation. Tolerance, missing samples, and scaling rate limits also affect the decision. See the [HPA algorithm](https://kubernetes.io/docs/tasks/run-application/horizontal-pod-autoscale/#algorithm-details).

#### Release while serving requests

Rolling deployment replaces instances in batches. Check capacity while each batch drains. Blue-green deployment keeps two environments and switches traffic between them at extra resource cost. A canary sends a fraction of traffic to the new version. Compare errors, latency, and invariants in comparable groups before increasing exposure.

All three approaches need schema changes that support overlapping versions. Mark a node for withdrawal while it can still serve traffic during propagation. Then stop accepting work, allow current requests a bounded time to finish, close resources, and recover unfinished tasks. Let long sessions resume from the last checkpoint. Rolling back application code leaves previously written data in place.

**How a canary can fail below the alert threshold.** Suppose the canary gets 5% of traffic and fails 2% of requests. The old version fails 0.1%. In 100,000 requests at exactly those rates, the new version has 100 errors in 5,000 and the old has 95 in 95,000. The overall rate of 0.195% stays below an illustrative 0.2% alert threshold while canary users see twenty times the error rate.

Compare by version, route, and equivalent user group. A trial limited to staff accounts may miss failures that affect students. Agree on stopping conditions, sample requirements, and rollback authority before expanding the release.
