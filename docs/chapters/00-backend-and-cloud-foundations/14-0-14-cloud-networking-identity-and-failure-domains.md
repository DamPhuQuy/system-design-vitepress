
<a id="sec-0-14"></a>

### 0.14. Cloud networking, identity, and failure domains

[Part 0](#sd-0) · [Contents](#contents)

One arrow from app to database hides several independent checks. Can the app resolve the name, exchange packets, establish a secure session, authenticate, and execute the intended SQL?

#### Locate the resources and the failures they can share

A **region** is a geographic deployment area. A **zone** is a placement and fault isolation boundary within a region, often backed by one or more data centers. A zone failure can affect many hosts together. Region-wide dependencies and customer mistakes can affect several zones together. Check the selected service and tier. Some resources live in one zone, some replicate across zones when configured, and some expose a global name while data placement remains a separate decision.

Read [AWS Availability Zones](https://docs.aws.amazon.com/global-infrastructure/latest/regions/aws-availability-zones.html), [Google Cloud regions and zones](https://cloud.google.com/compute/docs/regions-zones), and [Azure availability zones](https://learn.microsoft.com/en-us/azure/reliability/availability-zones-overview). Verify actual service availability, placement, and identity of zones when coordinating across accounts or subscriptions. A convenient zone label may be scoped to one account or subscription.

Choose a region by measuring latency from likely users and checking service availability, data location requirements, cost, and recovery options. Include backups, logs, replicas, and support access in a data location review. Two regions add transfer delay and another write coordination problem. First identify the disruption that one region cannot cover and the maximum tolerable loss and downtime.

Suppose registration peaks at 900 requests/s. A tested app instance sustains 300 requests/s at the required latency. Three instances meet the peak only while all are available. To survive any single zone loss without waiting for new capacity, let $n_z$ be the number of healthy instances in zone $z$, each with usable rate $q$. Require

$$
q\left(\sum_z n_z-\max_z n_z\right)\ge\lambda_{peak}.
$$

Two zones need at least three instances each under these assumptions. Three zones with a $2,2,1$ split leave at least three instances after losing the largest zone. Five total suffice on paper, with no extra margin in the worst case. This assumes routing redistributes traffic, all survivors retain their measured capacity, and downstream systems survive. A database or outbound gateway in the lost zone can still break the journey. A shared bad release can break every zone.

For managed SQL, inspect standby placement, replication mode, what remains readable during failover, the writer endpoint, and how pools reconnect. A read replica may lag and require a separate promotion procedure. Some HA standbys cannot serve reads. Compare [RDS Multi-AZ deployment types](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Concepts.MultiAZ.html), [Cloud SQL PostgreSQL HA](https://cloud.google.com/sql/docs/postgres/high-availability), and [Azure Database for PostgreSQL](https://learn.microsoft.com/en-us/azure/postgresql/flexible-server/overview). Rehearse a disconnect during commit. Preserve a stable operation ID so the client can resolve the outcome after reconnecting.

#### Trace a packet through a virtual network

A virtual private cloud (VPC), or virtual network (VNet) in Azure, defines a logical network with subnets, routes, and traffic controls. Its geographic scope varies.

| Question | AWS | Google Cloud | Azure |
|---|---|---|---|
| Where does the network exist? | Regional VPC, subnet in one Availability Zone | Global VPC, regional subnet spanning zones | Regional VNet, subnets can span zones |
| Which controls commonly filter workload traffic? | Stateful security groups on supported interfaces, optional custom subnet network ACLs | Stateful VPC firewall rules and applicable firewall policies | Stateful network security groups on supported subnets or interfaces |
| How can private workloads reach public IPv4 services? | A public NAT gateway with appropriate routes, among other options | Public Cloud NAT for eligible sources and routes | Explicit outbound connectivity such as Azure NAT Gateway |
| How can a service use a private path? | Supported VPC gateway or interface endpoints | Depending on service, Private Google Access, Private Service Connect, or private services access | Private Endpoint through Private Link or supported service endpoints, with different addressing and policy behavior |

Compare the [AWS VPC model](https://docs.aws.amazon.com/vpc/latest/userguide/how-it-works.html), [Google Cloud VPC](https://cloud.google.com/vpc/docs/vpc), and [Azure VNet](https://learn.microsoft.com/en-us/azure/virtual-network/virtual-networks-overview). Check how a managed runtime joins or reaches the network. An app and a managed database in the same region do not automatically share a private route. For example, [Cloud Run VPC connectivity](https://cloud.google.com/run/docs/configuring/connecting-vpc) includes decisions about attachment and which outbound traffic enters the VPC.

An IPv4 CIDR prefix such as `10.20.0.0/16` fixes the first 16 bits. A prefix of length $p$ contains $2^{32-p}$ addresses before provider reservations. Splitting a /16 into /24 networks gives $2^{24-16}=256$ subnets with 256 addresses each. Leave room for temporary rollout interfaces, managed endpoints, and future connections to other networks. Overlapping ranges complicate peering and VPN routing. Private addresses need a connected route to be reachable.

Consider this **AWS-style example**. Use `10.20.0.0/16` for the VPC. In zone A, use `10.20.1.0/24` for the entry tier, `10.20.11.0/24` for app instances, and `10.20.21.0/24` for database placement. In zone B use third octets 2, 12, and 22 respectively. These are example allocations. A managed database may use a subnet group and choose its own addresses.

| Source and destination | Routing decision | Access decision |
|---|---|---|
| Student to public HTTPS listener | DNS points to the public load balancer. Its public entry subnets have the required internet gateway path | Accept TCP 443 and present the correct certificate |
| Load balancer to private app | Use the VPC's local route to registered healthy targets on TCP 8080 | Admit the balancer and required probes. Protect internal transport according to the trust model |
| App to PostgreSQL | Resolve the writer name to a reachable private address, for example `10.20.21.15`. The local route covers it | Admit TCP 5432 from the app group. Verify database TLS and the SQL role |
| App to a public mail API | In this example, send the app subnet's IPv4 default route to a public NAT gateway with an internet path | Allow required egress, verify TLS, authenticate to the mail service |
| Database to arbitrary internet hosts | Omit a general internet path where unnecessary | Permit only required flows and account for provider-managed maintenance |

In this simple route table, a matching `10.20.0.0/16` local route takes precedence over the less specific `0.0.0.0/0` default. Check provider-specific route types, priorities, and policy routing for more complex paths. A default route to an internet gateway alone does not give an IPv4 VM a public address. A route also grants no application permission. Inspect IPv6 separately, including `::/0`. A private IPv4 design can coexist with an unintended public IPv6 path.

[Source NAT](https://docs.aws.amazon.com/vpc/latest/userguide/vpc-nat-gateway.html) translates outbound source addresses and tracks mappings so replies can return. A public NAT service lets eligible private clients initiate internet traffic without publishing an inbound listener for those clients. [Cloud NAT](https://cloud.google.com/nat/docs/overview) has its own routing and source eligibility rules. Do not infer the same subnet layout from a similar product name. Check port exhaustion under high connection churn, public source IP allowlists, zone dependencies, and hourly or per-byte charges. NAT alone does not authenticate a peer or implement a destination allowlist.

A private service endpoint can avoid sending a supported service call through general internet egress. Test name resolution from inside the workload. It may need a private DNS zone, route, or service-specific policy. A private endpoint does not by itself prove that the public endpoint has been disabled. Inspect public access settings and test a disallowed path. [Azure Private Endpoint](https://learn.microsoft.com/en-us/azure/private-link/private-endpoint-overview) illustrates the role of a private address and DNS.

#### Check both directions and both connections

An [AWS security group](https://docs.aws.amazon.com/vpc/latest/userguide/vpc-security-groups.html) uses stateful allow rules. Replies to permitted connections can pass under connection tracking. Multiple attached groups contribute allows, so an extra broad group can undermine a narrow one. A [subnet network ACL](https://docs.aws.amazon.com/vpc/latest/userguide/vpc-network-acls.html) is stateless and evaluates ordered allow and deny rules. For a connection from client port 51032 to server port 5432, the reply targets 51032. Verify the actual ephemeral port range and rules at both subnet boundaries. [Azure NSGs](https://learn.microsoft.com/en-us/azure/virtual-network/network-security-groups-overview) support prioritized allows and denies. When both subnet and interface policies apply, check both. Google Cloud also has rule priorities, targets, and policy layers. Avoid translating rules by name alone.

A layer 7 HTTP proxy terminates one connection and opens or reuses another toward the app. The backend often sees the proxy as its network peer. Trust forwarded client addresses only from known proxies that sanitize incoming headers. A layer 4 load balancer works with transport flows and can have different source address behavior. Select by protocol, client IP requirements, TLS termination, health checks, timeout behavior, and internal or public reachability.

| Purpose | AWS | Google Cloud | Azure |
|---|---|---|---|
| Route HTTP by host or path | Application Load Balancer | Application Load Balancer | Application Gateway or Front Door, with different geographic scopes |
| Distribute transport flows | Network Load Balancer | Network Load Balancer variants | Azure Load Balancer |

Consult [AWS Elastic Load Balancing](https://docs.aws.amazon.com/elasticloadbalancing/latest/userguide/what-is-load-balancing.html), [Google Cloud load balancing](https://cloud.google.com/load-balancing/docs/load-balancing-overview), and the [Azure selection guide](https://learn.microsoft.com/en-us/azure/architecture/guide/technology-choices/load-balancing-overview). Verify probe sources and target ports. A healthy public TLS listener can still have no reachable backend. A passing HTTP health probe can coexist with a denied database operation.

#### Decide which identity may perform each action

A person signs in to administer the project. A deployment pipeline releases an image. A running process fetches an object. A student requests a document through that process. Keep these identities distinct. A storage service usually sees the application principal on a server-side download. The application must check the student's membership before using its own authority.

Identity and access management (IAM) answers a concrete question. Can **this principal** perform **this action** on **this resource** under **these conditions**? Include the credentials in use, inherited permissions, resource policies, organization restrictions, and any separate key access. Test one expected success and one expected denial with the actual runtime identity.

| Provider | Typical runtime identity | How to reason about permission |
|---|---|---|
| AWS | IAM role assumed by a workload, such as an EC2 instance role or ECS task role | The trust policy controls assumption. Evaluate applicable identity and resource policies, explicit denies, and restrictions such as boundaries, session policies, and organization policies. Cross-account access needs evaluation on both sides |
| Google Cloud | Attached service account or a federated workload principal | An allow binding assigns a role to a principal at a scope. Inspect inherited bindings, conditions, applicable deny policies, and other restrictions. Granting service account impersonation can expose its privileges |
| Azure | System-assigned or user-assigned managed identity in Microsoft Entra | Azure RBAC combines principal, role definition, and scope. Check inherited assignments, conditions, deny assignments, and whether the role includes the required data actions |

In AWS, an applicable explicit deny overrides an allow. The detailed combination rules depend on principal type and policy context. In Google Cloud, a narrower child allow policy alone cannot retract a permission inherited from a parent. In Azure, management actions and data actions can differ. Also check service-specific access paths such as storage keys. Use the provider's evaluator or audit evidence when rules interact. No single union or intersection formula covers all three systems.

Read [AWS policy evaluation](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic.html) and [roles](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles.html), [Google Cloud IAM](https://cloud.google.com/iam/docs/overview) and [deny policies](https://cloud.google.com/iam/docs/deny-overview), and [Azure RBAC](https://learn.microsoft.com/en-us/azure/role-based-access-control/overview) and [managed identities](https://learn.microsoft.com/en-us/entra/identity/managed-identities-azure-resources/overview).

Attach a narrow identity to each workload. Let a supported SDK obtain and renew temporary credentials. Keep long-lived keys out of source, images, and logs. For external CI, federation can exchange a trusted identity assertion for short-lived access. Restrict issuer, audience, and subject attributes to the intended repository, environment, or job. [Google Cloud Workload Identity Federation](https://cloud.google.com/iam/docs/workload-identity-federation) illustrates this exchange. Restrict who can deploy arbitrary code under a privileged identity. That ability can confer the workload's effective powers.

For TủĐề, allow the download API to read approved object versions only after its membership check. Give the thumbnail worker permission to read eligible originals and create previews within its assigned scope. Keep deletion of originals and schema changes outside both runtime identities. Where a service cannot express the required prefix or object restriction reliably, separate buckets or use an enforcing service boundary. Give the migration job a distinct database role. A cloud permission to connect can still leave SQL table privileges unsatisfied.

**Diagnose a failed download.** From the workload's environment, resolve the service name and compare the destination with the intended route. Check TCP connectivity, return traffic, TLS name and trust, then the authenticated principal. An HTTP 403 from the intended service means an HTTP responder was reachable. Inspect the requested operation, resource version, identity, policy conditions, expiry, and encryption key permissions. Confirm the responder because a proxy can also issue a 403. A timeout alone cannot distinguish a filter, unreachable route, exhausted pool, or slow service. Keep request IDs and sanitized evidence. Avoid broadening production permissions just to see whether the symptom disappears.

#### Practice locally and state what remains unverified

An emulator is a process that accepts a subset of a provider's API and implements behavior locally. Docker starts that process. The CLI or SDK still sends a request for an operation such as creating a bucket. An endpoint override directs the request to the local process. In real AWS, the normal regional endpoint, a real identity, provider policies, and the chosen account determine where the request goes and what it can do. A local web interface can display local resources. The AWS console cannot see a bucket that exists only inside the emulator.

This optional exercise needs Docker, AWS CLI, and a POSIX shell on the same machine. It needs no provider account or paid resource. Download the image first if it is absent. Use a fresh local emulator and a free loopback port. The example follows the [Floci project setup](https://github.com/floci-io/floci) and [AWS CLI endpoint configuration](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-endpoints.html). Record the CLI version. Replace the floating image tag with a tested repository digest for a shared lab.

```bash
docker run --rm -d --name tude-cloud-lab \
  -p 127.0.0.1:4566:4566 floci/floci:latest
docker image inspect --format '{{json .RepoDigests}}' floci/floci:latest
aws --version
```

Wait for the emulator to be ready. Run the following block as a unit. The subshell keeps the dummy credentials local. Every AWS command explicitly targets loopback. If the port is unavailable or a command fails, inspect the local container output before retrying. Keep the endpoint override in place.

```bash
(
  set -eu
  export AWS_ACCESS_KEY_ID=test AWS_SECRET_ACCESS_KEY=test
  export AWS_EC2_METADATA_DISABLED=true AWS_PAGER=""
  export NO_PROXY=127.0.0.1 no_proxy=127.0.0.1
  export AWS_CONFIG_FILE=/dev/null AWS_SHARED_CREDENTIALS_FILE=/dev/null
  unset AWS_PROFILE AWS_DEFAULT_PROFILE AWS_SESSION_TOKEN
  aws_local() {
    aws --region us-east-1 --endpoint-url http://127.0.0.1:4566 "$@"
  }
  work=$(mktemp -d)
  printf 'Tude sample exam\n' > "$work/source.txt"
  aws_local s3api create-bucket --bucket tude-local-lab
  aws_local s3api put-object --bucket tude-local-lab \
    --key exams/sample.txt --body "$work/source.txt"
  aws_local s3api head-object --bucket tude-local-lab --key exams/sample.txt
  aws_local s3api get-object --bucket tude-local-lab \
    --key exams/sample.txt "$work/copy.txt"
  cmp "$work/source.txt" "$work/copy.txt"
  printf 'Bytes match. Lab files are in %s\n' "$work"
)
```

After inspecting the results, stop this disposable emulator with `docker stop tude-cloud-lab`. The launch used `--rm` and no persistent mount. Treat emulator data as disposable. The two host files remain in the printed temporary directory. If the client itself runs inside another container, its loopback points to that container. On a shared Docker network, use the emulator's service name and internal port instead.

| Evidence from the exercise | What still needs independent verification |
|---|---|
| CLI request shape, endpoint selection, object key, metadata lookup, byte equality | Actual account policy evaluation, encryption key access, audit records |
| Local error handling when the process is unavailable | Regional routing, service failover, zone loss, retry behavior under real throttling |
| Behavior of this emulator version and configuration | Provider quotas, public exposure, firewall enforcement, storage durability, latency, and charges |

A local region argument selects request context. It cannot place two copies in independent physical zones on one laptop. An emulator may accept network or IAM configuration without enforcing every rule. Label such claims unverified in your design. You can still complete the following exercises on paper.

#### Design exercises with answers

**1. The database is private, but the app times out.** A developer's laptop can connect through a VPN. The managed HTTP service resolves the database name to a public address. Opening TCP 5432 to the world seems like a quick test. Which evidence should you gather first?

Compare DNS answers inside the runtime and on the laptop. Verify the runtime's private network attachment, resolver, chosen egress routes, source range or identity, return path, and applicable filters. Check the database listener and TLS name. The laptop proves a different path. Fix the intended private resolution and route, then test from the runtime with its own credentials. A broad public rule would test another design and expose the listener.

**2. Can two zones keep downloads working?** Each zone has enough app capacity. The metadata database has a tested cross-zone standby. The API calls a public identity endpoint through a single zonal outbound path in zone A whenever cached credentials expire. Zone A fails. Existing downloads continue for several minutes. Does that establish zone tolerance?

No. Cached credentials can conceal the missing renewal path. Exercise fresh authentication, token renewal, new connections, and database promotion after the cache window. Provide an independent outbound path, a suitable resilient service endpoint, or another verified renewal mechanism. Check both capacity and access policy on the surviving path.

**3. Prepare a deployment decision without buying infrastructure.** Draw the smallest topology that meets a stated downtime target. For every arrow record source identity, destination name, protocol and port, authorization check, timeout, likely failure, and any metered transfer. For every persistent resource record the writer, lifetime, failure domain, backup location, and restore test.

One defensible first design for a course site that can tolerate a tested cold restore is one VM for the API and worker, PostgreSQL with an independent recovery copy, and private object storage. Expose only the intended HTTPS entry and a controlled administrative path. Restrict database access to the workloads that need it. Document the single-host outage explicitly. If uninterrupted registration during host loss becomes mandatory, add independent serving capacity and a tested data failover path. Verify the surviving path under peak demand before claiming the stronger guarantee.
