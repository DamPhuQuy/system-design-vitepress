
<a id="sec-8-2"></a>

### 8.2. Measure replication lag at each stage

A log sequence number (LSN) identifies a position in WAL. With monitoring privileges on the primary, use reports from directly connected standbys to estimate where progress slows.

```sql
SELECT application_name, state, sync_state,
       pg_wal_lsn_diff(pg_current_wal_lsn(), sent_lsn) AS unsent_bytes,
       pg_wal_lsn_diff(sent_lsn, write_lsn) AS transport_and_write_bytes,
       pg_wal_lsn_diff(write_lsn, flush_lsn) AS pending_flush_bytes,
       pg_wal_lsn_diff(flush_lsn, replay_lsn) AS pending_apply_bytes
FROM pg_stat_replication;
```

The [PostgreSQL administration functions](https://www.postgresql.org/docs/current/functions-admin.html) define `pg_current_wal_lsn()` as the primary's write position. The first byte difference starts there, so it can omit changes still in WAL buffers. Compare `pg_current_wal_insert_lsn()` and `pg_current_wal_flush_lsn()` with the write position to distinguish insertion, writing, and flushing. These samples do not form an atomic snapshot of the cluster.

Positions can be missing or late. Examine a series of samples. A large send-to-write gap can reflect network delay, a slow receiver, or late feedback. For a large flush-to-replay gap, inspect CPU, I/O, and query conflicts during replay. The time since the last replayed transaction can mislead. After an hour without writes, a fully caught-up standby can look an hour behind. See [PostgreSQL monitoring statistics](https://www.postgresql.org/docs/current/monitoring-stats.html#MONITORING-PG-STAT-REPLICATION-VIEW).

#### Lab on receipt and read visibility

Use an isolated primary and asynchronous hot standby with administrative access, free disk space, and the `duty` table from section 7.4. Pause replay only on the test standby. WAL accumulates during the pause. Always resume replay, even if measurement fails.

1. Put both assistants on duty on the primary. Wait for a fresh standby query to count 2. Check that `SELECT pg_is_in_recovery();` returns true there.
2. Run `SELECT pg_wal_replay_pause();` on the standby. Wait until `pg_get_wal_replay_pause_state()` reports `paused`. On the primary run `UPDATE duty SET active=false WHERE person='B';` and commit.
3. Count active assistants in fresh transactions on both nodes. Predict which gap will grow. Wait for the standby's position report and run the LSN query on the primary.
4. Run `SELECT pg_wal_replay_resume();` on the standby. Check that replay passes the change and both reads agree. Background writes may keep the gap fluctuating.

One run used two PostgreSQL 16.2 processes on a single host. We sampled after each position report.

| Stage | Primary count | Standby count | Flushed but awaiting replay |
|---|---:|---:|---:|
| Before the change | 2 | 2 | 0 bytes |
| Replay paused, write committed | 1 | 2 | 600 bytes |
| Replay resumed and caught up | 1 | 1 | 0 bytes |

The 600 bytes measure the log gap in that run. Other updates may generate different amounts of WAL. This experiment isolates replay lag. Testing survival of host loss requires separate failure domains.

#### Estimate catch-up time

Let $B$ be the WAL backlog in bytes, $g$ the generation rate, and $a$ the replay rate, both in bytes/s. For $B>0$ and roughly constant rates,

$$
\frac{dB}{dt}\approx g-a,\qquad T_{catchup}\approx\frac{B}{a-g}\quad(a>g).
$$

A 6 GiB backlog with generation at 32 MiB/s and replay at 48 MiB/s takes $6144/16=384$ seconds to drain. If replay drops to 30 MiB/s, the backlog grows.

Catch-up time and the age of a displayed record answer different questions. To measure the delay users see, periodically write a version marker on the primary. Use one observer's clock to time how long each replica takes to serve it. The polling interval limits resolution.
