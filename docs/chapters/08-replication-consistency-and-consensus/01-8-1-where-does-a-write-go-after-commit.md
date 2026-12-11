
<a id="sec-8-1"></a>

### 8.1. Where does a write go after COMMIT?

PostgreSQL records changes in its write-ahead log (WAL). Before a modified data page reaches durable storage, the corresponding log records must be durable. With standard durability settings, PostgreSQL can acknowledge commit once the necessary log is durable, even if some table pages are still in memory. It uses the log for crash recovery. Include this traffic when estimating write load from table growth.

In physical streaming replication, the primary sends WAL. A standby receives it, writes it, flushes it to storage, and replays it to update what readers can see. Each milestone carries a different guarantee, assuming storage honors its promises.

| Milestone | What you know | What can still go wrong |
|---|---|---|
| Local flush | The primary has a durable local log | A replica may still lack it |
| Remote write | The receiving operating system accepted the write | An OS crash before flush can lose it |
| Remote flush | The receiver has a durable log | A query there may still miss the change |
| Remote apply | The receiver replayed the change | An older open snapshot or another replica may still show stale data |

In PostgreSQL, inspect `synchronous_standby_names` and `synchronous_commit` together. With synchronous standbys configured, `on` waits for the required group to flush. `remote_apply` waits for replay. Without a synchronous group, `on` alone provides no extra durable copy. Asynchronous replication reduces the dependence of write latency on standby speed. Promoting a lagging standby can lose acknowledged transactions.

When local and remote waits overlap, approximate acknowledgment latency by

$$
T_{ack}\approx T_{prepare}+\max(T_{local},T_{remote,(k)})+T_{reply}.
$$

Preparation precedes the wait and the reply follows it. If any $k$ standbys suffice, $T_{remote,(k)}$ is the $k$th fastest acknowledgment. Measure both waits in the maximum from the same starting instant. For sequential stages, follow the actual critical path. A policy that prioritizes specific machines also changes which response determines latency. Repeat measurements with the fastest machine unavailable.

See [WAL](https://www.postgresql.org/docs/current/wal-intro.html), [commit acknowledgment settings](https://www.postgresql.org/docs/current/runtime-config-wal.html), and [streaming replication](https://www.postgresql.org/docs/current/warm-standby.html).
