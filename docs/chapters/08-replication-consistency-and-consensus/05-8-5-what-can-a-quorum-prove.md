
<a id="sec-8-5"></a>

### 8.5. What can a quorum prove?

For one key on a fixed set of $N$ replicas, let $S_W$ contain the $W$ nodes acknowledging a write and $S_R$ the $R$ nodes answering a read. Their union has at most $N$ members, so

$$
|S_W\cap S_R|\ge\max(0,W+R-N).
$$

Thus $W+R>N$ guarantees a read/write intersection. Similarly $2W>N$ guarantees that two write sets intersect. With $N=3,W=2,R=2$, the remaining two nodes can still form both quorums after one failure if they can communicate. With $W=3,R=1$, one answer suffices to read, but one missing node blocks write acknowledgment.

Intersection proves that at least one responding node received the write. Correct reads also depend on version selection, partial and concurrent writes, stale replica repair, and membership changes. The shared node may know two conflicting versions. With clock skew, picking the largest timestamp can discard the later operation. A sloppy quorum temporarily writes outside the original set, invalidating the fixed-set argument. See [Dynamo, SOSP 2007](https://www.allthingsdistributed.com/files/amazon-dynamo-sosp2007.pdf).

**Counterexample.** A, B, and C start at version 0. A write of version 1 reaches only A before the client disconnects, short of two acknowledgments. Suppose nodes expose partial writes and readers pick the highest of two versions without writing it back. A read from A and B returns 1 and finishes. A later read from B and C returns 0. Both gathered a quorum. Treating the interrupted write as effective explains the first read but contradicts the second. Ignoring it leaves the first read unexplained. A linearizable protocol needs additional rules for visibility or safe propagation before replying.
