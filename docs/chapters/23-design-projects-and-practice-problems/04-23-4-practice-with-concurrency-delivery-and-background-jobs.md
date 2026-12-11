
<a id="sec-23-4"></a>

### 23.4. Practice with concurrency, delivery, and background jobs

#### A. Course registration

Twenty thousand students arrive over ten seconds and submit three choices each. Prevent schedule conflicts and overbooking. Support cancellations and a waiting list. Decide whether the three choices form one transaction or three independent decisions. Specify how to resolve a timeout and how to test two students competing for the final seat.

**Worked answer.** Independent choices imply an average of 6,000 enrollment attempts/s during the burst. A class-row lock can protect capacity. Two different classes can still overlap for one student. Serialize timetable updates per student or enforce an appropriate time-range constraint. Define a common lock order and bound retries after aborted transactions. For an all-or-nothing bundle, validate all three before commit.

Where applicable, use a PostgreSQL [exclusion constraint on overlapping ranges](https://www.postgresql.org/docs/current/rangetypes.html#RANGETYPES-CONSTRAINT) keyed by student and normalized meeting times. Account for semesters, alternate weeks, and timetable changes. When cancellation frees a seat, recheck the next candidate's eligibility and notify them after commit. Submit from two devices for the same student and reconcile the roster after replay.

#### B. Class chat

There are 200 rooms with 100 online members each. Every room receives two messages/s at 500 bytes each. Members need history after going offline. Administrators can revoke membership, and the UI must suppress duplicates. Estimate write and delivery rates.

**Worked answer.** The service receives 400 messages/s. Including delivery to the sender, it can emit 40,000 copies/s, or 20 MB/s of payload. Store each message once with an ID, a position within the room, and a client retry key.

After reconnecting, fetch missed messages from a cursor and merge with live traffic by ID. Test a message arriving between the history query and subscription. One solution subscribes first, buffers incoming messages, reads history through a known position, then merges and checks for gaps. Bound buffers for slow clients. Recheck permissions on room entry, during catch-up, and on revocation during a session. Measure p99 from send to display, the fraction of synchronizations that leave gaps, and the number of connections with full buffers.

#### C. Grading submissions

Six thousand submissions arrive uniformly over 120 seconds. Each needs two CPU-seconds on average. Every result is due within five minutes of closing. Students submit untrusted code. Address capacity and isolation separately.

**Worked answer.** The total demand is 12,000 CPU-seconds. Starting immediately gives 420 seconds and an ideal lower bound of 29 cores. Waiting until closing requires 40 cores. Keeping up throughout intake takes about 100 cores at ideal utilization. With 40 cores running from the start, the ideal rate is 20 submissions/s. At closing, 3,600 remain and take 180 seconds to drain.

Startup, long tails, retries, and expensive submissions reduce the margin. A single submission arriving at second 120 and needing 310 seconds of serial work on one core will miss the remaining 300-second deadline regardless of cluster size. A guarantee for every submission requires an execution bound or a contract that accepts a timeout as a valid result.

Limit CPU, elapsed time, memory, process count, and output. Run submissions in disposable isolated environments. Block unnecessary network access, separate privileges from the production database, control the grader, and keep secrets out of the runtime. If you cannot provide sufficient isolation, use a dedicated service or restrict the lab to your own code. Record the assignment, test suite, and runtime versions for reproducibility. Kill a worker after it writes the result but before it acknowledges the job.
