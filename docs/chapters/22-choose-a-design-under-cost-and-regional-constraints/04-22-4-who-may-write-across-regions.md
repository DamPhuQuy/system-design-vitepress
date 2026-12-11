
<a id="sec-22-4"></a>

### 22.4. Who may write across regions?

A CDN may cover nationwide downloads. Add a write region only after identifying a latency, recovery, or legal constraint.

1. **One write region.** Send bookings to the region that owns the class. Cache public documents elsewhere and label stale reads. During a partition, public reads may continue while bookings wait or remain unconfirmed.
2. **Standby region.** Replicate asynchronously and rehearse startup. Before promotion, establish the recovery point, fence the old writer, and reconcile potentially missing confirmations. Resynchronize the former primary from the current authority. DNS changes leave existing connections intact.
3. **Multiple write regions.** Partition authority or coordinate writes affecting the same invariant. With one vote in each of three regions and two durable votes required, a leader needs at least one remote round trip. At 35 and 120 ms, losing the faster path can raise the network floor from 35 to 120 ms before other costs. Putting two votes in one region reduces normal latency but loses the majority if that region fails.

You can divide 100 seats into regional allowances of 60 and 40. Local atomic decrements preserve the total if rights never duplicate, including during transfers and recovery. One region may reject bookings while the other has 20 seats. You must still handle revocation, cross-region duplicates, and backups that might revive spent rights. A single writer is usually easier to verify for one class.

Read [Spanner](https://research.google/pubs/spanner-googles-globally-distributed-database-2/). Find where transactions wait, how the system bounds clock uncertainty, and which assumptions your infrastructure can support.
