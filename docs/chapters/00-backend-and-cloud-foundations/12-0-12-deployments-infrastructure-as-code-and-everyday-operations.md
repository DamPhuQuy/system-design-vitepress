
<a id="sec-0-12"></a>

### 0.12. Deployments, infrastructure as code and everyday operations

For the full exercises, follow [a Kubernetes rollout](#sec-25-7) or [a change from source to rollback](#sec-26-3). Start with the local delivery lab if you operate one VM.

[Part 0](#sd-0) · [Contents](#contents)

#### Follow one release through CI and delivery

Continuous integration (CI) checks changes as developers merge work frequently. Continuous delivery keeps a tested candidate ready to deploy, with a release decision that may be manual. Continuous deployment also sends qualifying changes to production automatically. Deploying code and enabling behavior can happen at different times. A feature flag lets a team expose an already deployed path to selected users. Give the flag an owner, a default if configuration fails and a removal date.

For a small service, a release can follow these steps.

1. Start from a clean checkout. Resolve locked dependencies, compile if needed, check formatting and types, and run fast tests. Record the revision and tool versions.
2. Build the deployable image. Test it against a disposable database, including startup from empty state and upgrade from a representative previous schema. Exercise an actual request and inspect dependency and image scan findings.
3. Publish the candidate to a registry. Record the immutable digest, test results, dependency inventory and who authorized release. Restrict publishing and deployment credentials. A test job running untrusted changes should have neither production secrets nor production write access.
4. Deploy that digest with the target environment's settings. Check readiness and a user-visible operation. Compare failure fraction, latency and completed work against a baseline. Watch both versions while they overlap.
5. Stop or reverse the rollout on a correctness violation or unacceptable degradation. Verify the recovery through the same operation and inspect backlog and durable state. Keep previous artifacts and compatible configuration available through the rollback window.

A single VPS may need only a scripted replacement with a brief planned interruption. If downtime matters, a rolling deployment replaces instances gradually and temporarily reduces spare capacity unless you add capacity. Blue-green keeps old and new groups available while traffic shifts. A canary gives a candidate a limited share of traffic first. These choices can overlap. A canary using only staff accounts may miss a problem confined to a large customer.

Suppose two instances each sustain 80 requests/s within the latency target. Peak demand is 130 requests/s. Taking one down leaves a shortfall of 50 requests/s. A 20-second replacement can accumulate roughly 1,000 requests if callers wait and nothing rejects or times out. After recovery, 30 requests/s of spare throughput would take about 33 seconds to clear that backlog under steady arrivals. Options include temporarily adding a compatible instance, moving the rollout off peak, or scheduling an interruption. Confirm the database can support any extra connection pools. Chapter 6 develops the traffic and rollout mechanics.

#### Schema changes and the limits of rollback

Rolling back an image restores old code. A database row, object, payment or message already produced by new code survives. Ask whether the previous version can read every state the new one can create. Include workers consuming queued messages long after the producing service changes. See [AWS on rollback safety](https://aws.amazon.com/builders-library/ensuring-rollback-safety-during-deployments/).

Suppose a service wants to replace `full_name` with `display_name`, initially with identical meaning. Renaming the column in one migration breaks old instances immediately. Split the transition.

1. **Expand.** Add a nullable column. Check lock duration, disk requirements and behavior on a representative table. Run a controlled migration once under coordination, record its version and stop deployment on unexpected failure.
2. Deploy compatibility code that still reads the old field and writes both in the same transaction. Wait until old writers, including scheduled jobs, have gone. Keep the old field authoritative while any old writer can change it.
3. **Backfill.** Copy old values to the new field in bounded, restartable batches. Coordinate concurrent updates so stale snapshots cannot overwrite newer edits. Check mismatches as well as nulls. An old writer may have changed a row after a dual write. Measure lock waits, replica lag and log growth. Pause if the migration harms serving traffic.
4. Switch reads only after reconciliation. Keep both writes while rollback requires the old field. If you restore an old-only writer, return reads to the old source and reconcile again before another cutover.
5. **Contract.** Once the rollback window closes and no consumer depends on the old field, stop writing it. Remove it in a later migration after verifying usage. Dropping the column closes off older binaries. A forward repair may now be the safest option.

If the fields acquire different meanings, copying between them may lose information. Define the transformation and its reversibility first. Restoring yesterday's database just to undo a deployment can erase valid writes made since yesterday.

#### Infrastructure as code and drift

A VM, subnet, firewall rule, DNS record and managed database can all be provider resources. Infrastructure as code puts their desired configuration under version control. A provider translates changes into service API calls. The code can explain how to recreate a database service. Recovering the records inside it still requires a data recovery plan.

Terraform uses [state](https://developer.hashicorp.com/terraform/language/state) to map resource addresses in code to remote object identities and store related metadata. For example, the address `example_server.api` might refer to provider object `vm-42`. Treat those names as illustrative. If someone changes that VM's size in the console, configuration, last state and current reality can disagree. That difference is drift.

In a prepared, authorized sandbox project, an ordinary workflow looks like this. The last command changes real resources and can incur cost. Run it only after inspecting the target account, region, state and planned effects.

```bash
terraform init
terraform fmt -check
terraform validate
terraform plan -out=reviewed.plan
terraform show reviewed.plan
terraform apply reviewed.plan
```

Initialization prepares the backend, modules and providers. Commit the provider selection lockfile and pin module versions deliberately. Validation checks configuration consistency. A normal plan typically reads remote objects, compares them with the desired configuration and proposes changes. Inspect replacements, deletions, public access and storage effects. A saved plan contains sensitive data and can become stale. Replan and review again after intervening changes. Applying a saved plan runs the approved operations without a second interactive confirmation.

Use separate state and credentials for environments with different risks. Store team state in an access-controlled, encrypted and versioned backend with [locking support](https://developer.hashicorp.com/terraform/language/state/locking). Serialize applies. A lock coordinates cooperating state writers. It cannot stop manual console changes or two independent states managing the same object. Protect state, backups and plans like credentials. Marking an output sensitive mainly controls display. See [sensitive data in Terraform](https://developer.hashicorp.com/terraform/language/manage-sensitive-data).

If the larger VM was intentional, update configuration and review the new plan. If accidental, plan a safe return to the declared size. A refresh-only operation can reconcile recorded state with remote reality while leaving configuration unchanged, so a later normal plan can still propose undoing the manual change. Import an existing resource deliberately if bringing it under management. If an apply fails halfway, inspect actual resources and state before replanning. Infrastructure changes are rarely one atomic transaction. See the [drift tutorial](https://developer.hashicorp.com/terraform/tutorials/state/resource-drift).

#### A first incident investigation

Record when the symptom began, which users and versions are affected, and one failing example without private data. Compare an external request with an internal one. Change one thing at a time and preserve logs before replacing a container. In the lab, these commands inspect different boundaries.

```bash
docker compose ps
docker compose images
docker compose logs --since 10m api
docker compose port api 8080
curl -i --max-time 3 http://127.0.0.1:18080/ready
docker compose exec -T api id
docker compose exec -T api df -h /state
```

| Observation | Next discriminating check |
|---|---|
| Container exits immediately | Inspect exit status, startup logs, required configuration, file permissions and memory events |
| Internal request works, host request fails | Check listener address, published port and host filtering |
| Host request works, public request fails | If external access is intended, check DNS, TLS, proxy routes and upstream reachability |
| Liveness works, readiness fails | Test the specific dependency operation under the service identity. Check its deadline and recent schema changes |
| Everything reports healthy but work disappears | Reconcile accepted operations with durable results. Verify the active mount and database identity |

Start with structured logs carrying time, service, release, operation, duration, outcome and a correlation ID. Count arrivals, completions and errors, measure latency distributions and track a scarce resource such as pool wait or disk space. Exercise a known user action from outside the host. Give actionable alerts a recipient and a short recovery procedure. Chapters 15 through 18 show how to connect these measurements. Avoid pasting raw environment dumps or sensitive request bodies into tickets.

#### Back up and prove you can restore

Decide how much recent committed work you can lose and how long users can wait for recovery. These are the recovery point and recovery time objectives, RPO and RTO. A nightly copy with no later logs can lose nearly a day even when every copy succeeds. For 120 GB at a sustained 40 MB/s, transfer alone takes $120{,}000/40=3{,}000$ seconds, or 50 minutes in decimal units. A one-hour recovery target leaves just ten minutes for detection, provisioning, replay, verification and switching traffic if those steps run sequentially.

Use a database-aware backup or a documented consistent snapshot procedure. Copying an open database file can miss journal state. Store protected copies outside the failure domain. Separate deletion permissions, encrypt sensitive data, keep recoverable keys, set retention and monitor the age of the latest verified recovery point. Include objects referenced by database rows and the configuration required to read them. A replica can faithfully reproduce accidental deletion.

For the counter lab, keep the original running. Use a fresh destination directory named `restore-check` and Python 3 with SQLite on the host. The [SQLite online backup API](https://www.sqlite.org/backup.html) makes a consistent copy. See [Python's SQLite interface](https://docs.python.org/3/library/sqlite3.html). The following commands assume you have made exactly one increment so far. Run each step only if the previous one succeeds.

```bash
mkdir restore-check
docker compose exec -T api python - <<'PY'
import sqlite3
from contextlib import closing
with closing(sqlite3.connect("file:/state/counter.db?mode=ro", uri=True)) as src:
    with closing(sqlite3.connect("/tmp/snapshot.db")) as dst:
        src.backup(dst)
PY
docker compose cp api:/tmp/snapshot.db ./restore-check/counter.db
curl -fsS -X POST http://127.0.0.1:18080/add
python3 - <<'PY'
import sqlite3
from contextlib import closing
with closing(sqlite3.connect("file:restore-check/counter.db?mode=ro", uri=True)) as c:
    print(c.execute("PRAGMA integrity_check").fetchall())
    print(c.execute("SELECT n FROM counter WHERE id=1").fetchone())
PY
```

The live response should show two. The isolated copy should print `[('ok',)]` and `(1,)`. Integrity and freshness are separate checks. To exercise the restored data through the application, use the same local image with only the copy mounted. On a typical local Linux host the command selects your non-root numeric user and group so the process can write to your disposable directory. User namespace mappings and host policies can change effective permissions. If access fails, use an appropriate isolated test identity or run the Python program against the copy on an isolated host. Avoid granting broad access.

```bash
docker run --rm --name sd-counter-restore --user "$(id -u):$(id -g)" \
  -p 127.0.0.1:18081:8080 \
  --mount "type=bind,src=$PWD/restore-check,dst=/state" \
  sd-counter-lab:local
```

From another terminal, read `http://127.0.0.1:18081/` and confirm one. Add once to the copy and verify the original at port 18080 stays at two. Stop the disposable service with `docker stop sd-counter-restore`. Run `docker compose down` in the project directory to remove the original containers and network while retaining the named volume. Avoid the volume removal option if you need that data.

A copy on the same machine only rehearses the procedure. In a real drill restore off-host into an isolated environment, disable outbound notifications and payments, time every step and check a representative user operation. Record the latest recovered transaction and compare observed loss and elapsed time with both objectives.

#### When a scheduler helps

Compose is often sufficient for one host. Kubernetes becomes worth studying when a team needs placement and recovery across nodes and can operate the control plane or pay for a managed one. Its controllers repeatedly compare desired and observed state. A Pod groups containers scheduled together with a shared network namespace and optional shared volumes. A Deployment manages replacement and rollout of replicated Pods through ReplicaSets. A Service supplies a stable network destination for changing endpoints. Read [Deployments](https://kubernetes.io/docs/concepts/workloads/controllers/deployment/), [Services](https://kubernetes.io/docs/concepts/services-networking/service/) and [probes](https://kubernetes.io/docs/concepts/configuration/liveness-readiness-startup-probes/).

A failed readiness probe normally removes a Pod from ordinary Service traffic. Repeated liveness failure can restart a container. A startup probe delays the other probes until startup succeeds. Making liveness depend on a shared database can cause a restart storm during a database outage. Requests guide scheduling, limits constrain usage and persistent storage needs its own lifecycle. Scheduling three copies of the SQLite lab with three independent files would produce three counters. Decide who owns shared state before scaling.

#### Check your reasoning

1. A commit changed the default timeout from one second to five. Production still times out at one second. Find three explanations you can distinguish without redeploying.
2. An operator doubles a VM's memory during an incident. Terraform proposes replacing it tomorrow. What should the next engineer inspect before applying?
3. A release adds an unfamiliar message type. Can the old worker safely return after you roll back the API?

**Answers.** Compare the deployed digest with the build record, inspect the effective nonsecret setting for older overrides and time each boundary for an earlier proxy or client deadline. Also check which instance served the request. For the VM, compare the intended emergency change, actual provider object, state mapping and configuration. Identify why replacement is required and what happens to attached storage, addresses and traffic. Preserve the change in code if it should stay. For the worker, inspect messages already queued, retries and dead letters. Keep a compatible reader or drain and convert messages safely before restoring an older consumer. Test that path with a saved example.
