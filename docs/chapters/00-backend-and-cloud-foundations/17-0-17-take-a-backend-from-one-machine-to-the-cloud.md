
<a id="sec-0-17"></a>

### 0.17. Take a backend from one machine to the cloud

[Part 0](#sd-0) · [Contents](#contents)

Use this exercise to connect the separate labs. Port the **behavior** of 0.16 to your normal framework. Do not expose the fixture. A practical starting point is a Spring Boot application with PostgreSQL, a worker in the same repository, and Nginx terminating HTTPS. Keep public documents in object storage if they need independent delivery. Leave Redis out until you can name something worth caching or a queue requirement the pending table cannot meet.

#### Pass 1. Make a single host understandable

Write the following inventory before moving anything. Substitute your actual paths and ports. A service name such as `db` can resolve on a Compose network while remaining unknown on the host.

| Connection | Who starts it? | Destination in this example | First piece of evidence |
|---|---|---|---|
| Browser to edge | Browser | Public DNS name, TCP 443 for HTTPS over TCP | Certificate name, HTTP result and client time |
| Edge to app | Nginx | Private app listener on 8080 | Upstream address, status and elapsed time |
| App to database | App connection pool | Private database listener on 5432 | Pool acquisition, authenticated role and query time |
| Worker to recipient | Worker | Approved HTTPS endpoint | Event ID and durable receipt or unknown outcome |
| Operator to service | Deployment identity | Management API or restricted administration path | Audit event with actor and release digest |

Assign a budget to memory, CPU, database connections and disk separately. For example, an 8 GiB host might need 2 GiB for the app at peak, 2.5 GiB for the database, 0.7 GiB for the worker and 1 GiB for other services and the OS. That leaves 1.8 GiB under those assumptions. Check simultaneous peaks, file cache accounting and temporary overlap during a release. Two app copies at peak would exceed the estimate by 0.2 GiB. A heap limit alone excludes native memory. Use measurements from the same accounting boundary to avoid counting shared pages twice.

Add a deploy identifier to logs. Run a normal booking, a stale update and a denied read. Locate the relevant records without storing session cookies. Restart only the app. Confirm the login behavior you promised, the committed seat count and the pending event count. Restore the database into an isolated target with outbound sends disabled. A restored outbox can contain events the recipient has already seen.

#### Pass 2. Decide what a second host should protect

| Proposed move | Benefit to test | New failure or cost | Evidence that would justify it |
|---|---|---|---|
| Move the worker to host B | Separate bursty CPU and memory from requests | Remote database traffic, more credentials, partitions | API tail improves under identical ingestion load and pending age stays acceptable |
| Put a second app behind a balancer | Keep serving during app replacement | Shared edge or database can still fail, more connections | Deliberate loss of either app meets the request target at peak |
| Move PostgreSQL to managed hosting | Delegate selected patching, backup and failover tasks | Network dependency, maintenance windows, fees | Restore and reconnect drills meet explicit objectives |
| Put large objects behind a CDN | Reduce origin transfer and distant read latency | Cache invalidation, access control, transfer charges | Lower measured origin traffic without unauthorized reads |

Moving the worker may simply move contention to database locks. Compare lock wait, I/O, API p99 and oldest job age under the same input. If a concurrency limit on the existing worker solves the problem, document the avoided second host.

**Failure arithmetic.** Two identical app instances each sustain 90 requests/s at the target latency in a representative test. Peak is 120/s. In normal operation 60/s each looks comfortable. Losing one leaves 90/s of tested capacity. To keep the full peak after one instance loss, the simple equal-capacity estimate requires $\lceil120/90\rceil+1=3$ instances. Repeat the test with one removed. Shared bottlenecks, skew and failover delays can invalidate the estimate. Decide whether shedding low-priority work is cheaper and acceptable.

#### Pass 3. Write a deployment plan you could reverse

1. **Choose a boundary.** Name the account or project, region, data restrictions, owner and teardown date. Draw the public endpoint and every private hop. Document how an operator regains access if the usual deployment path fails.
2. **Provision the destination.** Use a separate environment and synthetic records. Create a runtime identity with the minimum data actions. Keep deployment permissions separate. Test one allowed object and one forbidden object with the runtime identity itself.
3. **Establish connectivity.** Check DNS from the app environment, route, firewall, TLS name, database login and a small authorized query, in that order. A laptop test uses different routing and credentials.
4. **Choose one write authority.** For a small planned migration, announce a write pause, drain writers and workers, record the final source position, copy or catch up, verify counts and business totals, then enable the new writer. Include scheduled jobs. Keep the old writer fenced. Chapter 9 covers migrations with shorter pauses.
5. **Send a small, identifiable workload.** Compare user outcomes, pool wait, lock time, queue age and cost per useful completion with the old path. Test a fresh login and a write followed by a read. Decide the rollback trigger before shifting more traffic.
6. **Plan the first write after cutover.** Before it, reverting to an unchanged old database may be safe. After it, reverting blindly can erase acknowledged work. Freeze writes, reconcile or transfer the delta and verify it before switching authority again. DNS caches and open connections can keep old endpoints busy.
7. **Close the experiment.** Export evidence without sensitive data. List resources by region and project. Check disks, snapshots, object versions, public addresses, load balancers, gateways, logs and retained backups. Remove only disposable resources you own. Recheck usage after billing data arrives.

#### What to verify on a real provider

A console, CLI and SDK can request the same underlying operation. Their defaults, identities and extra helper calls can differ. In a sandbox, record the active identity, region, endpoint, resource name and effective request for each interface. Compare the resulting resource through a separate read. A successful local API call verifies the subset of behavior the emulator implements. See [AWS guidance on testing cloud integrations](https://docs.aws.amazon.com/lambda/latest/dg/testing-guide.html).

Try a read-only check before creating resources. On AWS, `aws sts get-caller-identity` reports the principal behind the selected credentials. On Google Cloud, `gcloud auth list` and `gcloud config list` show CLI account and configuration. Application Default Credentials can select another identity. Run an authorized read through the actual workload and inspect the corresponding audit evidence where enabled. Keep identifiers and credentials out of public notes. See [AWS STS](https://docs.aws.amazon.com/cli/latest/reference/sts/get-caller-identity.html) and [Google Cloud ADC](https://cloud.google.com/docs/authentication/application-default-credentials).

| Drill | Expected observation | If it fails |
|---|---|---|
| Runtime reads an allowed test object | Content hash matches the fixture | Check identity, endpoint, object version and encryption permissions |
| Same runtime reads another tenant’s protected object | Access denied without leaking contents | Stop rollout and inspect the effective access path, including signed links and caches |
| Replace an app instance during reads | Other healthy instances serve within the agreed loss budget | Inspect readiness lag, draining and connection reuse |
| Pause worker, book, resume | Pending age rises, then falls. Each committed event has one intended effect | Check retries, dead letters, duplicate handling and recipient evidence |
| Restore isolated data | Known records and relationships survive, outbound sends stay disabled | Check backup coverage, keys, permissions and replay position |
| Compare estimated and billed usage | Differences have units and a named cause | Look for idle provisioned time, minimum billing increments, cross-zone bytes and retained logs |

If you have no cloud account, complete the packet path, policy table, capacity estimate and rollback decision on paper. Label each prediction. Leave provider enforcement, costs and failover timing open until you measure them.

**A useful deliverable.** Write one page recommending a change or keeping the current deployment. Include the user promise, a measured bottleneck, two plausible explanations, a discriminating test, cost per month, residual failure domains and a rollback condition. A reader should be able to reject your recommendation using evidence you named.
