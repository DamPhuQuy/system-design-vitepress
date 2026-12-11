
<a id="sec-14-3"></a>

### 14.3. Release safely while versions coexist

Practice verifying the deployed bytes and reversing a failed candidate in [Chapter 26](#ch-26).

A gradual update moves from the old version alone through a mixed state to the new version alone. Test the mixed state explicitly. A worker may consume old events days after every HTTP server has upgraded.

| Release method | Conditions and resources | What to check |
|---|---|---|
| In-place maintenance window | A single-host lab that tolerates a short outage | Previous image, data copy, measured recovery time |
| Rolling | Replace batches while retaining enough capacity with one batch out | Compatibility in both directions, pools during temporary overlap, connection draining |
| Blue-green | Maintain two environments for fast traffic switching | Configuration drift, cost of duplicated resources, often a shared database |
| Canary | Route a subset of users to the new version and compare with a control | Stable assignment, enough samples per endpoint and tenant, predefined stop criteria |
| Feature flag | Activate behavior independently of deployment | Safe default, tests for both branches, owner and removal date |

To drain an instance, mark it unavailable for new routing. Handle late arrivals according to policy while routes converge. Then stop accepting new work and allow a bounded interval for in-flight work to finish. Workers acknowledge only after persisting results as required. For WebSockets, stagger reconnects with jitter and support replay from the last position when needed. A liveness check should identify cases where restarting helps. If every instance restarts when the database slows, rebuilding all the pools consumes capacity during the shortage.

Track the source revision, pinned dependencies, build configuration, and immutable artifact identifier together. Check dependencies, restrict CI privileges, and keep release keys inaccessible to untrusted jobs. Promote the same tested artifact across environments. Compare its digest against a trusted record and verify signatures or provenance where warranted. A digest comparison loses its value if someone can alter both the artifact and the reference. Record configuration, schema, and feature flag versions for reproduction. [NIST SSDF, SP 800-218](https://csrc.nist.gov/pubs/sp/800/218/final) covers secure development practices.

**Example migration from a filename column to an object key.** Use the expand, migrate, contract pattern.

1. Add a nullable column. Test schema lock modes and wait times on comparable data. Deploy readers that understand both formats and maintain the data old readers need.
2. Once all writers are compatible, backfill in restartable batches with checkpoints. Use a version condition to avoid overwriting recent edits. Throttle according to I/O, locks, WAL, lag, and user latency. Track progress across the database and object store so partial failures can be reconciled.
3. Count missing rows and verify checksums and access rights. Try the new read path for a cohort and log discrepancies with limits. Pause expansion on unexplained differences.
4. Switch reads and monitor. Preserve a return path for the agreed interval. Drop the old column in a separate change only after retiring old consumers, draining delayed jobs, ending rollback needs, and establishing a way to read old backups.

Rolling back an image restores earlier logic. Sent email, altered data, and deleted files may require reconciliation, compensation, or a forward fix. Identify the last step at which reversal is still simple.
