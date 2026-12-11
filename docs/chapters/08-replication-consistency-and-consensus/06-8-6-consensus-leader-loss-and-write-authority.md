
<a id="sec-8-6"></a>

### 8.6. Consensus, leader loss, and write authority

Consensus lets nodes agree on decisions despite some crashes or network delays. In [Raft](https://raft.github.io/raft.pdf), replicas maintain an ordered log. Terms increase monotonically. A candidate needs a majority of votes and must pass each voter's log freshness check. A leader can commit a current-term entry once a majority has replicated it, committing the preceding prefix as well. Election restrictions and the current-term rule protect committed history.

With $N$ fixed voting members, a majority is $q=\lfloor N/2\rfloor+1$. To make progress after $f$ crashes requires $N\ge2f+1$, communication among survivors, and eventually favorable enough timing to elect a leader. Three nodes tolerate one crash, four still tolerate one, and five tolerate two. This model excludes nodes that deliberately lie. Three virtual machines on one host can all fail together. An arbitrary follower may still serve stale reads even when the cluster replicates its log by consensus.

**Safety** rules out an invalid outcome such as confirming the same seat for two people. **Liveness** requires eventual completion under stated assumptions. Losing a majority can force commits to stop to preserve safety. A local timeout gives no proof that the previous leader has died.

PostgreSQL streaming replication leaves election and isolation of the old primary to the failover design. Decide who can promote, which replica is fresh enough, how to block old write paths, and how the previous primary rejoins. Fencing can disconnect the former owner from storage or require increasing generation numbers that the write destination enforces. A DNS change leaves existing connections open.

Suppose worker A holds generation 41 and stalls. Its lease expires and B receives generation 42. If A wakes and writes with 41, the destination must reject it. One implementation updates the current generation at the destination during handoff, then checks it atomically with each business write. If storage remembers only the largest generation seen per object, a write with 41 may slip through before that object's first write with 42. To enforce the boundary at handoff, install the fence before recognizing the new owner. Tokens also cannot stop duplicate email at an external service that ignores them.

**Self-check.** Two data nodes lose contact while both still serve clients. Should the standby promote itself because a ping fails? If both accept writes, exclusive ownership is unproven. Reliably fence the old node or combine arbitration with enforced write authority. A witness can help decide who owns writes, yet cannot supply missing records. Even three replicas can all apply the same accidental deletion. Keep historical backups and rehearse recovery.
