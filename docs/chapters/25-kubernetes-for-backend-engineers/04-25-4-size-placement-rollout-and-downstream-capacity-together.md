
<a id="sec-25-4"></a>

### 25.4. Size placement, rollout and downstream capacity together

A CPU **request** contributes to placement and relative CPU allocation under contention. One CPU unit is one logical CPU's worth of execution capacity in the environment. A request of `250m` means 0.25 CPU. A CPU **limit** can throttle a container even while the host has idle capacity. Compare throttling, runnable work and tail latency. A low average over five minutes can hide brief exhaustion.

Memory requests affect scheduling. A container can suffer an out-of-memory kill when the kernel cannot satisfy a memory allocation within its cgroup limit, even if the node has free RAM. Node pressure can also cause eviction. Check the last termination reason, node conditions, cgroup events and application evidence. Exit status 137 alone identifies neither the cause nor a memory leak. Include native allocations, buffers and concurrent requests in addition to the heap. See [the memory investigation](#sec-23-8).

#### How many replicas fit?

For one simple Pod template, let $A_j$ be allocatable node capacity of resource $j$, $U_j$ the sum of existing requests and $r_j>0$ the incoming Pod request. A resource-only upper bound is

$$
n_{fit}=\min_{j:r_j>0}\max\left(0,\left\lfloor\frac{A_j-U_j}{r_j}\right\rfloor\right).
$$

Use one node at a time. Include node agents in existing requests. For ordinary concurrent containers, add requests across the Pod. With init containers, restartable sidecars or Pod overhead, use the scheduler's effective request rules. Placement also depends on node labels, taints, volume location, Pod count limits and topology rules.

Suppose a node has 1,200 millicores and 1,500 MiB left after existing requests. A Pod requests 300 millicores and 400 MiB. CPU permits four, memory permits three. Two such nodes fit at most six. If you run all six, a rollout that must add one before removing any old Pod can stall. Losing a node leaves space for three. Check whether those three can actually serve peak traffic.

A topology spread constraint can limit imbalance across zones or hosts. A hard rule can leave Pods Pending when no eligible placement exists. A soft rule can place multiple copies in a shared failure domain. Inspect actual placement and simulate each loss. Count surviving capacity, including the shared database and gateway.

#### Reserve room for old and new copies

A rolling Deployment with desired count $N$ can allow extra Pods through `maxSurge` and a temporary availability reduction through `maxUnavailable`. For percentages, round surge up and unavailable down. With seven replicas and 25% for each, plan for two extra and one unavailable during a healthy controlled rollout. Existing failures can leave fewer available. Terminating Pods can continue consuming resources and connections beyond the nominal surge count.

For a conservative database check let $N_{max}$ be the upper replica target, $S$ allowed surge at that target, $T$ an allowance for additional terminating Pods still holding connections, $p$ a per-Pod connection cap, $B$ other clients and $M$ the usable database budget after reserves. Require

$$
(N_{max}+S+T)p+B\le M.
$$

With $N_{max}=8$, $S=2$, $T=1$, $B=20$ and $M=120$, a pool of ten could demand 130 connections. Nine per Pod gives 119. This is a budget check under the stated overlap. A hung shutdown or repeated rollout can exceed $T$. Observe actual sessions and use a hard admission boundary if the database cannot tolerate an overrun.

A **PodDisruptionBudget** (PDB) constrains supported voluntary evictions, such as a routine node drain through the eviction API. It cannot prevent a machine failure. Direct deletion and workload-controller rollouts can bypass this protection. Configure rollout policy separately. A strict PDB can block maintenance when a replacement cannot become ready. Investigate why there is no spare placement before overriding it.

#### Understand three separate delays

A Horizontal Pod Autoscaler (HPA) changes desired replicas using metrics. The scheduler still needs somewhere to put them. A node autoscaler, if installed, may add nodes in response to unschedulable demand. New Pods then need to start and become eligible for traffic. Measure each delay.

For identical Pods, the simple estimate from [6.4](#sec-6-4) is $\lceil N m/m^*\rceil$. Suppose four Pods each use 300 millicores and request 500. Utilization relative to requests is 60%. At a 50% target the estimate is five Pods. Changing each request to 1,000 halves the reported utilization at the same work rate and suggests three. Placement simultaneously becomes harder. Request tuning changes the feedback signal. Check sample availability, resource requests, stabilization, scaling policies and configured bounds before expecting an exact count. Resource metrics usually require a provider such as Metrics Server. Coordinate configuration updates so repeated deploys do not reset an autoscaler's replica target.

A worker blocked on remote I/O can have low CPU and an old backlog. Consider oldest age and useful completion rate. If a hot row serializes every job, more workers add contention. If arrivals exceed capacity by 80/s for 45 seconds while new Pods start, about 3,600 jobs must wait or leave. At 120/s spare capacity after startup, draining those retained jobs takes another 30 seconds. Compare both delays with the user deadline.

Sources include [resource management](https://kubernetes.io/docs/concepts/configuration/manage-resources-containers/), [topology spread](https://kubernetes.io/docs/concepts/scheduling-eviction/topology-spread-constraints/), [disruptions](https://kubernetes.io/docs/concepts/workloads/pods/disruptions/) and the [HPA algorithm](https://kubernetes.io/docs/tasks/run-application/horizontal-pod-autoscale/#algorithm-details).
