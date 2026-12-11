
<a id="sec-0-13"></a>

### 0.13. Cloud fundamentals and choosing compute and storage

[Part 0](#sd-0) · [Contents](#contents)

A student searches TủĐề and downloads a PDF. On one virtual private server (VPS), Nginx can receive both requests, the app can query PostgreSQL, and a local disk can supply the PDF. Before moving any part to a cloud service, identify the problem that move solves, who will operate it, where state survives, and what the provider meters.

#### What you rent and what you still own

A cloud resource is something you can manage through an API, such as a virtual machine (VM), disk, or database instance. To specify a deployment, name the service, region, size, configuration, and pricing plan.

[NIST SP 800-145](https://csrc.nist.gov/pubs/sp/800/145/final) describes cloud computing through self-service provisioning, network access, pooled resources, elasticity, and metered use. Public, private, community, and hybrid describe deployment arrangements. Infrastructure, platform, and software as a service describe how much of the stack the customer manages. A public cloud can host an application that only staff can reach.

| Operating model | What the provider typically operates | What the team still decides or maintains |
|---|---|---|
| Infrastructure as a service (IaaS), such as a VM | Buildings, physical hosts, virtualization, underlying network | Guest OS patches, process supervision, application, access rules, backup and recovery |
| Platform as a service (PaaS), such as a managed application runtime | Host OS, scheduling, much of process replacement | Code, dependencies, runtime settings, identity, data, service limits, release and recovery tests |
| Software as a service (SaaS), such as hosted email | The application and its underlying stack | Account access, sharing rules, retained data, export and continuity plans |

Managed services move individual tasks across this boundary. With managed PostgreSQL the provider may patch the engine, retain backups, or promote a standby under a selected plan. You still design indexes, size connection pools, choose retention and placement, and prove that a restore meets the deadline. A provider can maintain the storage hardware perfectly while an application grants public access to a private exam. The [AWS shared responsibility model](https://aws.amazon.com/compliance/shared-responsibility-model/) gives examples of how duties change by service.

For a full disk, who gets the warning, how far can it grow automatically, and at what cost? After a deletion, who can restore records without overwriting later registrations?

#### Find a resource, its owner, and its bill

To restart the right API, verify the administrative scope, location, resource ID, and caller in the console or command-line interface (CLI).

| Provider | Resource organization | Consequence for a student project |
|---|---|---|
| AWS | An organization has a root and optional nested organizational units containing accounts. Accounts own resources. Many resources also have a region | Check the active account, assumed role, and region. An organization policy can restrict an account even when a local role appears to allow an action |
| Google Cloud | An organization can contain folders and projects. Projects contain most service resources. A project can also exist outside an organization | Check project ID, principal, enabled APIs, location, and linked billing account. A parent grant can reach multiple projects |
| Azure | A Microsoft Entra tenant supplies identities. Management groups organize subscriptions. A subscription contains resource groups, which contain resources | Check directory, subscription, resource group, and the resource's own location. A resource group's metadata location need not match each member's location |

See [AWS Organizations concepts](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_getting-started_concepts.html), the [Google Cloud resource hierarchy](https://cloud.google.com/resource-manager/docs/cloud-platform-resource-hierarchy), and the [Azure Resource Manager overview](https://learn.microsoft.com/en-us/azure/azure-resource-manager/management/overview). A billing relationship, a permission boundary, and a network boundary can cover different sets of resources. Two VMs in the same project can have no route between them. Two different accounts can deliberately exchange traffic.

Give each lab sandbox an owner, expiry date, and inventory. Tags help allocate cost, but provide no isolation by themselves. Separate administrative scopes can protect production from experimental permissions, quota exhaustion, and accidental cleanup.

#### Follow a management action and a user request

The **control plane** manages configuration and placement. Creating a bucket, setting retention, changing the number of instances, or attaching a role are management actions. The **data plane** serves the workload. Fetching an object, running SQL, or forwarding a packet exercises a serving path. Exact API classifications and permissions vary by service. [Azure's distinction between the two planes](https://learn.microsoft.com/en-us/azure/azure-resource-manager/management/control-plane-and-data-plane) explains why the ability to manage a resource need not grant direct access to its contents. Management privileges may still allow someone to grant themselves access or retrieve a key. Review those indirect paths.

One console wizard may issue several API calls. A CLI makes the target and arguments easy to record. A software development kit (SDK) lets application code call services. Declarative infrastructure as code (IaC) records desired configuration, compares it with known state, and proposes changes. Protect its state and plans because they may contain sensitive values. Inspect replacements and deletions before applying a plan. A successful create response can mean that provisioning has started. Wait for readiness and test the actual operation.

Suppose the management API is temporarily unavailable. An existing load balancer may still forward traffic to healthy instances. Adding replacements, changing routes, or retrieving new credentials may fail, depending on their dependencies. Test this distinction on paper by removing every management call from the request diagram. If each PDF download asks a provisioning API which bucket to use, move stable discovery to configuration where possible. Record how long cached configuration or credentials remain usable and what happens when they expire.

#### Match compute to the process

A container image packages a process. Choose its host by trigger, duration, restart behavior, required OS control, and idle cost.

| Need | AWS examples | Google Cloud examples | Azure examples |
|---|---|---|---|
| Operate a VM, including the guest OS | EC2 | Compute Engine | Virtual Machines |
| Run a managed container workload | ECS service or task on Fargate | Cloud Run service or job | Container Apps or Container Apps Jobs |
| Run event handlers | Lambda | Cloud Run functions | Azure Functions |
| Operate workloads through the Kubernetes API | EKS | GKE | AKS |
| Use managed PostgreSQL | RDS for PostgreSQL | Cloud SQL for PostgreSQL | Azure Database for PostgreSQL Flexible Server |

The [cross-provider comparison](https://cloud.google.com/docs/get-started/aws-azure-gcp-service-comparison) groups services by purpose. Check execution time limits, supported protocols, persistent mounts, request concurrency, idle CPU, startup behavior, event delivery, network integration, and minimum billable units before porting an application.

- A single VM fits a small, steady workload when the team can patch it, back it up, and accept its failure domain. A Docker Compose stack on that VM still goes down with the host. Adding a restart policy covers a narrower failure.
- A managed HTTP container fits a stateless API that can start on demand. Store authoritative data outside the process. Treat local files as scratch unless a particular persistent mount has a verified lifetime. A request-bound runtime may suspend CPU or stop the instance after the response. Persist follow-up work before replying and give it a supported worker or job runtime.
- A finite job fits a nightly index rebuild. Save checkpoints and define success, retries, and the effect of running twice. A continuous queue consumer needs a runtime that stays active or a trigger that can start consumers from zero. CPU-based scaling alone cannot observe a backlog when no consumer is running.
- An event function fits bounded work such as recording a newly uploaded object. Check retry and duplicate delivery behavior. A 20-minute video conversion needs a runtime with enough execution time, storage, CPU, and a way to resume or retry safely.
- Managed Kubernetes makes sense when several workloads need its scheduling, policy, or deployment interfaces and the team can operate them. Count cluster upgrades, networking, resource requests, and on-call work. One HTTP endpoint and one periodic job rarely establish that need by themselves.

[Fargate](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/AWS_Fargate.html) provides compute for tasks. An ECS service, its scaling policy, and any front end determine how many tasks run and how HTTP reaches them. [Cloud Run service autoscaling](https://cloud.google.com/run/docs/about-instance-autoscaling) and [Azure Container Apps scaling rules](https://learn.microsoft.com/en-us/azure/container-apps/scale-app) expose different triggers and settings. In [Lambda concurrency controls](https://docs.aws.amazon.com/lambda/latest/dg/configuration-concurrency.html), reserving concurrency can protect a function's allocation and cap its use. Provisioning initialized environments addresses startup latency. These choices have different billing and latency effects.

#### Work a serverless design backward from the database

“Serverless” assigns host provisioning to the platform. You still choose the allowed concurrency and how to handle more work than downstream services can accept. Scaling to zero, where supported and enabled, can cut idle compute charges. The next request can pay for scheduling, process startup, connection setup, and cache warmup. A minimum of warm instances can reduce that delay. It also costs money and leaves cold starts possible during a burst.

Suppose a TủĐề API receives a steady $\lambda=600$ requests/s. Mean time inside an instance is $W=0.12$ s, excluding any wait before admission. Each instance allows $c=20$ requests in flight. For planning, aim for mean occupancy no higher than $u=0.60$ of this limit. By Little's law, the mean population in the stated boundary is $\lambda W=72$ if the traffic is stable and admitted. A first estimate is

$$
n_{concurrency}=\left\lceil\frac{\lambda W}{cu}\right\rceil
=\left\lceil\frac{72}{12}\right\rceil=6.
$$

The 60% target is a planning assumption. A platform can scale on other signals. If each request also consumes 8 ms of CPU, total demand is $600\times0.008=4.8$ CPU-seconds/s. With one vCPU per instance and a chosen mean CPU target of 60%, plan for at least $\lceil4.8/0.60\rceil=8$ instances. Use the larger estimate, then check memory, skew, startup delay, and tail latency under load. A low concurrency limit may start more instances. A high limit may simply move waiting into each application.

Now suppose PostgreSQL accepts 120 connections. Reserve 20 for administration and recovery and 20 for background work. The API has 80. If a rollout or burst can leave 12 instances alive, each with one pool capped at 10, the API can request 120 connections. Even the eight-instance estimate leaves no margin at that pool size.

$$
n_{live}\,n_{pools/instance}\,p_{max}+C_{other}\le C_{DB}.
$$

Here $p_{max}$ is connections per pool and $C_{other}$ includes reservations. For 12 instances and one pool each, $\lfloor80/12\rfloor=6$ leaves eight spare API slots. Four independent worker processes per instance, each creating a pool of six, would invalidate that calculation.

Does a pool of six provide enough throughput? Suppose 70% of requests take one connection for a mean 25 ms. Expected busy connections across the service are $600\times0.70\times0.025=10.5$. A pool of six per instance looks plausible at even load. If a lock pushes the mean hold time to 250 ms at the same requested rate, demand rises to 105 busy connections. The API cannot sustain that flow within its budget. Inspect pool wait and lock duration, bound admission, and reduce hold time. Adding application instances can increase pressure.

Treat $n_{live}$ as a scenario to test. Include draining revisions, jobs, reconnect bursts, and extra instances. [Cloud Run documents temporary overshoot of maximum instances](https://cloud.google.com/run/docs/configuring/max-instances). A per-revision setting also needs care when several revisions serve traffic. Enforce a database-side limit or use a bounded pooler where the connection ceiling must hold. Check session state, prepared statements, and transaction semantics before adopting transaction pooling. An authentication connector can secure access without multiplexing sessions. See [Cloud SQL PostgreSQL connection management](https://cloud.google.com/sql/docs/postgres/manage-connections).

For a first cloud design, draw a managed HTTP service, a separate PostgreSQL instance with durable storage, and an object bucket. The service connects to the database through a supported network path and authenticates as a limited role. Running the PostgreSQL process inside each disposable API instance would give separate histories and tie data lifetime to request scaling. A persistent disk alone would still leave writer coordination, backups, and recovery to solve.

#### Decide where bytes belong

| Interface | What the caller does | AWS | Google Cloud | Azure |
|---|---|---|---|---|
| Block | Reads and writes addressed blocks through a disk device. A file system or database manages layout | EBS | Persistent Disk or Hyperdisk | Managed Disks |
| File | Opens paths on a shared file system using protocols such as NFS or SMB where supported | EFS for NFS, selected FSx offerings | Filestore for NFS | Azure Files |
| Object | Sends API requests against named objects in a bucket or container | S3 | Cloud Storage | Blob Storage |

A block volume suits a database that needs random writes and durable flush behavior. Check attachment scope, failure domain, persistence after VM deletion, throughput, I/O operations per second (IOPS), and latency. Multiple attachments, where supported, require a file system or application that coordinates writers. A snapshot taken during writes may require crash recovery. Coordinate application-consistent backups when several volumes or stores must agree.

A shared file service helps when existing software expects directories, permissions, locks, or rename behavior across hosts. Verify protocol support, locking, visibility after close, and performance with many small files. A network mount makes a remote dependency look local. Measure how the application behaves if file operations stall.

Object storage fits PDFs, videos, exports, and backup archives. Keep object versions or immutable keys and checksums in metadata. Plan for requests to fail between an object upload and a database commit. A mount adapter can expose path syntax while retaining object-specific write, rename, or caching behavior. Check those semantics before placing a database on any mounted store. For restricted or infrequently read data, also check retrieval latency, minimum retention charges, encryption key access, lifecycle rules, and whether a deleted version can be recovered.

Compare the [AWS storage overview](https://docs.aws.amazon.com/whitepapers/latest/aws-overview/storage-services.html), Google's [disk](https://cloud.google.com/compute/docs/disks), [file](https://cloud.google.com/filestore/docs/overview), and [object](https://cloud.google.com/storage/docs/objects) interfaces, and the [Azure Storage overview](https://learn.microsoft.com/en-us/azure/storage/common/storage-introduction). Choose a redundancy mode and backup policy separately.

**A disk sizing check.** Suppose a volume can sustain 3,000 IOPS and 125 MiB/s for the test conditions, and the VM has no tighter limit. With mean operation size $s$ MiB, a useful upper bound is

$$
B_{effective}\le\min(B_{volume},B_{host},IOPS_{effective}\times s).
$$

For 8 KiB operations, $s=8/1024$ MiB. The IOPS ceiling permits only 23.44 MiB/s. At 256 KiB, the same simple arithmetic gives 750 MiB/s before the 125 MiB/s cap. Verify how the provider splits or charges large operations, whether burst credits expire, and what queue depth is needed. A database doing synchronous commits can hit a latency limit well before either ceiling.

#### Estimate the bill and check quotas before promising capacity

A quota limits consumption within a scope, such as vCPUs per region, addresses per network, or API calls per minute. Some quotas can be raised. A fixed product limit may require a design change. An approved quota cannot guarantee physical capacity. A budget generally monitors spending. Check the provider's actions and reporting delay before relying on it to stop charges. See [Google Cloud quotas](https://cloud.google.com/docs/quotas/overview) and [AWS Budgets](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/budgets-managing-costs.html).

For each dependency, record its limit, scope, current use, peak demand, temporary rollout demand, and failover demand. A region with a quota of 32 vCPUs and 22 already allocated can add ten one-vCPU instances. A release needing 12 extra instances fails even if the final fleet fits. Reduce batch size only if the remaining fleet can still serve the target load.

For a first estimate, multiply each billable quantity by a rate in matching units. Include idle databases, public addresses, load balancers, NAT time and bytes, inter-zone or inter-region transfers, internet delivery, API operations, snapshots, log ingestion, and retention. Apply tiers, minimums, discounts, and taxes separately. Draw arrows for byte flows and identify which side each meter charges. Stored size in GB-month and delivered volume in GB answer different questions.

Consider **invented rates** in dollars for one month. Ignore free tiers and taxes. A VM costs 18 flat. A request-driven alternative charges 0.000020 per billed instance-second and 0.40 per million requests. Both designs use a database costing 24 and 100 GB of objects at 0.02 per GB-month. Both deliver 600 GB at 0.06 per GB. Assume 2 million requests, 250,000 billed instance-seconds, and no other charges for this exercise.

| Item | VM | Request-driven service |
|---|---:|---:|
| Application | 18.00 | $250000\times0.000020+2\times0.40=5.80$ |
| Database and stored objects | 26.00 | 26.00 |
| Delivery | 36.00 | 36.00 |
| Total | 80.00 | 67.80 |

At fixed request count, equal application cost occurs at $(18-0.80)/0.000020=860000$ billed instance-seconds. Multiple simultaneous requests may share an instance-second. Several concurrent instances can each accrue one. Check the actual CPU, memory, idle, startup, and rounding rules. A new fixed networking charge of 15 on the request-driven side would reverse the ranking. Compare only plans that meet the same correctness and latency requirements. Chapter 22 relates cost to successful operations.

**Exercise.** The API becomes idle for 20 hours a day. Which charges definitely disappear if the platform scales it to zero? What would you measure before moving it?

**Answer.** During periods with no allocated instances, a pure active-instance meter accrues no instance time. Database, stored files, retained logs, reserved capacity, and networking resources can still cost money under their own plans. Measure actual billed time, first-request latency after idle periods, database reconnect behavior, and transfer volume. If all downloads go through the application, compare direct authorized object delivery and account for the access policy in Chapter 14.
