
<a id="sec-13-7"></a>

### 13.7. Transfer write authority and test failover

An observer that loses contact with the primary cannot tell whether it died or became isolated. Independent promotion decisions can create two write histories. Use an authoritative coordinator or an explicit manual procedure at small scale. **Fencing** must prevent the old primary from writing, for example by cutting power or revoking write access even for open connections. Changing DNS leaves existing clients and pools connected.

Establish the scope, restrict writes while authority is uncertain, and fence the old writer. Compare replica freshness and the risk of lost commits. Decide whether to accept the loss or wait. Promote the standby, reroute, and force pools to reconnect if necessary. Verify read-after-write behavior and reconcile uncertain operations. Rebuild a standby from the valid history. Fail back only after verifying synchronization and a procedure that preserves a single writer. See [PostgreSQL on failover](https://www.postgresql.org/docs/current/warm-standby-failover.html).

**Lab.** Use synthetic data and two separate instances. Generate steady background traffic and record acknowledged operation IDs externally. In run A, stop the test primary process. In run B, isolate only the observer's path to the primary while an existing client can still reach it. Record detection time, loss of the old writer's authority, first successful write on the replacement, and return to stable service. Count missing acknowledged IDs and duplicates. Measure any interval during which both sides could write. Stop before promotion if fencing is unverified, even if the outage lasts longer than planned.

**Exercise.** Three app instances each sustain 400 requests/s at the latency target. Peak demand is 900 requests/s. After losing one instance, should every failed request retry once? Does a replica lag reading of 4 seconds prove that the database meets a 5-second RPO?

**Solution.** With balanced traffic and enough downstream capacity, the two survivors handle 800 requests/s. A sustained peak requires dropping, deferring, or diverting at least 100 requests/s. Retries widen the gap. Surviving one loss under this model requires at least $\lceil900/400\rceil+1=4$ instances. A single lag value leaves the type of lag, the durable recovery point at failure, and the replica's condition after failure unresolved. Compare the actual commit sets in a drill.
