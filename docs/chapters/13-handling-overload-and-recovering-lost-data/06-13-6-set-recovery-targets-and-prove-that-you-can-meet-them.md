
<a id="sec-13-6"></a>

### 13.6. Set recovery targets and prove that you can meet them

Use [the readiness review](#sec-27-2) to decide who accepts a recovery gap, [the recovery exercise](#sec-27-8) to test the repair, and [13.9](#sec-13-9) to preserve evidence, repair selected records safely, and verify recovery.

**High availability** keeps service running through component failures. **Disaster recovery** restores service and state after major disruption. **Durability** concerns the survival of acknowledged data. A replica can copy an accidental deletion in milliseconds. An independent backup history lets you return to a point before the mistake.

Choose targets by business impact, as in the [AWS guide to recovery objectives](https://docs.aws.amazon.com/wellarchitected/latest/reliability-pillar/disaster-recovery-dr-objectives.html). The recovery point objective (RPO) is the maximum tolerable data loss expressed in time. The recovery time objective (RTO) is the maximum tolerable time to restore operations. Let $t_f$ be the disruption time, $t_p$ the latest recoverable valid point before failure, and $t_s$ the time the service passes acceptance checks. A successful drill meets both inequalities.

$$
t_f-t_p\le RPO,\qquad t_s-t_f\le RTO.
$$

An outage starts at 10:00. Recovery reaches 09:57 and verified service resumes at 10:32. With a 5-minute RPO and a 30-minute RTO, the team meets the data target and misses the service target by 2 minutes. At a steady 40 writes/s, losing exactly 3 minutes leaves about 7,200 transactions to reconcile. Count the actual set using receipts or an independent ledger. For silent corruption, also record when it began, when someone noticed, and which valid writes after the rollback point need separate recovery.

| Data | Decision | Mechanisms to test |
|---|---|---|
| Confirmed registrations | Can a receipt disappear after loss of a host or a region? | Durable commits, synchronous replicas in the required failure domains where needed, a reconciliation log, historical backups |
| Original PDFs | Can users upload again? Do database references still resolve to the correct versions? | Object versions, checksums, independent deletion permissions, a version map |
| Search index | How long does a rebuild take? How long can results be incomplete? | Preserve source data and checkpoints, measure rebuild rate, reopen lookup by ID first |
| Sessions and revoked tokens | Can old permissions return after restore? | Invalidate sessions by generation and refresh revocation state before reopening |

A zero RPO needs a stated failure model. To preserve every commit after permanent loss of one host, show that each acknowledged write was already durable elsewhere and that recovery selects a copy containing it. A broken synchronous link may require suspending acknowledgments. Keep history for logical errors even with synchronous replication.

**Locate the durability boundary.** In PostgreSQL, receipt in standby memory, a write to the operating system cache, a flush to durable storage, and replay visible to queries are distinct events. With synchronous standbys configured, `synchronous_commit=remote_write` waits for a remote file system write. An operating system crash there can still lose data. `on` waits for flush on the required synchronous standbys. `remote_apply` also waits for replay. Without a synchronous standby, `on` alone provides no second-host guarantee. Verify the transaction's effective settings, storage flush behavior, failure domains, and the replica actually chosen for promotion. See [PostgreSQL WAL settings and commit guarantees](https://www.postgresql.org/docs/current/runtime-config-wal.html).

The last valid business state can predate every store's latest backup. Suppose the database recovers to 10:00 and the object store to 09:57. The earlier time is only a candidate. If the database marked a file ready at 09:56 before upload finished and the matching object is missing, that state is invalid. Use immutable version IDs, verify the object before marking it ready, keep history for the full point-in-time recovery window, and reconcile references before opening. Separate unreferenced objects eligible for cleanup from missing objects that need recovery. Before replaying an outbox, reconcile external effects such as sent email and recorded charges.

For sequential recovery steps, add detection, decision, provisioning, copying, log replay, verification, and rerouting times. For parallel paths, use the critical path and account for I/O contention. Copying $V$ bytes at useful bandwidth $b$ bytes/s alone takes about $V/b$. At 100 MB/s, copying 240 GB in decimal units takes 2,400 seconds, or 40 minutes. A 30-minute target is impossible if the entire copy must finish before reopening. Consider a prepared standby, restoring hot data first, more bandwidth, or revising the commitment. Time decompression, WAL replay, and cache warmup too.

**When can users catch up?** A business impact analysis (BIA) asks each group what stops after 5 minutes, 1 hour, or 1 day, what workarounds exist, and when harm becomes intolerable. Reserve part of the process's maximum tolerable downtime (MTD) for re-entry, reconciliation, and backlog clearance. For sequential steps, one way to allocate time is $RTO_{IT}+T_{work}\le MTD$, where $T_{work}$ covers remaining business tasks. Count reconciliation once if the RTO already includes it. [NIST SP 800-34 Rev. 1](https://csrc.nist.gov/pubs/sp/800/34/r1/upd1/final) covers impact analysis, contingency strategies, and exercises.

Suppose processing stops for 15 minutes while an external source durably buffers 120 jobs/min. On restart, 1,800 jobs are waiting. Capacity is 180 jobs/min and arrivals continue at 120 jobs/min. Clearing the backlog takes about $1800/(180-120)=30$ minutes. The total of 45 minutes misses a requirement to catch up within 40 minutes of the outage. Keeping the 15-minute outage leaves 25 minutes, so capacity must reach at least $120+1800/25=192$ jobs/min. This assumes steady demand, comparable jobs, and no new failures. Count irrecoverable inputs separately if buffering fails.

| Strategy | What is ready before failure | Time often overlooked |
|---|---|---|
| Restore from backup | History, rebuild configuration, permissions, keys | Obtaining bandwidth, fetching images, verifying data |
| Keep critical data live | Database or replica running, serving tier still to build | Obtaining quota, configuring routes, checking versions |
| Small warm standby | All components needed to take some traffic | Scaling up, warming caches, absorbing the surge |
| Multiple active sites | Traffic and write authority already coordinated | Isolating faults, resolving conflicts, checking capacity after losing a domain |

With one VPS and a small budget, time a cold restore first. If configuration alone exceeds the target, automate that step and measure again. Add an active region when a measured gap remains and the team can rehearse failover and failback.

**PostgreSQL recovery lab**

1. Take a consistent base backup and continuously archive write-ahead log (WAL) records to independent storage. Point-in-time recovery (PITR) requires an unbroken WAL sequence from the backup's required starting position through the target. Preserve configuration, permissions, decryption keys, and extension versions. A logical dump can recover individual tables. WAL replay needs a physical base backup.
2. Write numbered heartbeats to a test database and keep an external list of acknowledged commits. Track the age of the last verified recovery point, archive errors, disk space, and WAL gaps. At low write rates an unfinished segment can delay archival.
3. Restore on an isolated network that blocks real email and webhooks. Choose a point before the bad operation. Verify the time zone and database timeline. Check heartbeats, seat counts, constraints, checksums for a sample of objects, and download permissions. Test both reads and writes.
4. For a local deletion, consider extracting just the missing rows from the restored copy and merging with conflict checks. Rewinding the whole database can erase later valid registrations.
5. Record step durations, the actual recovery point, missing data, an owner, and a retest date. Rotate copies outside the failure domain. Protect at least one from deletion by the normal operations account. Rehearse loss of the primary account or key where the scenario calls for it.

Use the deployed version of the [PostgreSQL continuous archiving and PITR documentation](https://www.postgresql.org/docs/current/continuous-archiving.html) for commands. A 24-hour backup schedule gives nominal spacing only. Corruption, incomplete copies, or missing keys can increase actual loss.

After a suspected compromise, the latest backup may include the offending configuration or account. Choose a trustworthy point from evidence. Rebuild in a clean environment with controlled identities and keys. Address the cause and review permissions before reconnecting. Measure valid data that needs separate recovery from the untrusted period. [NIST SP 800-184](https://csrc.nist.gov/pubs/sp/800/184/final) covers planning, testing, and improving recovery from security incidents.
