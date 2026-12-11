
<a id="sec-8-3"></a>

### 8.3. Choose a consistency guarantee for each operation

| Guarantee | A history to check |
|---|---|
| Read-your-writes | After you update a title to version 8, your session must never read version 7 of that document again |
| Monotonic reads | Once you see someone else's version 8, a later read in the same session cannot go back to 7 in that version history |
| Causal consistency | If B replies after reading A, observers must see a history compatible with A preceding B. A later deletion or permission change can still hide A in the UI |
| Eventual consistency | If writes stop and replicas continue exchanging state and resolving conflicts, they eventually converge. There is no inherent five-second bound |
| Linearizability | Each operation appears to take effect at an instant between invocation and response. Nonoverlapping operations retain their real-time order |
| Serializability | The effects of multi-object transactions match some valid serial order. That order alone need not respect real time |
| Strict serializability | Transactions admit a valid serial order that also respects real time |

Each contract answers a specific question. Read-your-writes lets authors see their own new posts. Friends might still have to wait. [Jepsen, Consistency Models](https://jepsen.io/consistency) maps the relationships and gives counterexamples.

#### Check a read/write history by hand

A register starts at 0. One observer records invocation and response times on the same clock. The only write sets the value to 1 and runs from 10 to 30 ms. A read at 20–25 ms returns 0. A second read at 32–35 ms also returns 0.

The first read overlaps the write. It can take effect before the write, so 0 is legal there. The second begins after the write completes and must see 1 under linearizability. One counterexample disproves the guarantee. Even millions of legal reads cannot establish it for every history. If a write times out, retain it in the history with an unknown outcome. It may still have taken effect. See the definition by [Herlihy and Wing](https://www.cs.cmu.edu/~wing/publications/HerlihyWing90.pdf).

Now keep the write at 10–30 ms. One client reads 1 at 12–15 ms. Another reads 0 at 18–22 ms. Both overlap the write. Can this history be linearizable? The first result places the write before the first read. The second places it after the second read. The reads do not overlap, so their order is fixed. No single position for the write satisfies both.

Across hosts, clock skew can make wall-clock log timestamps imply a false order. One test process can record sends and replies to establish some definite ordering constraints. In a distributed execution, local order, send before receive, and transitivity define the *happened-before* relation. Events unrelated by it are causally concurrent even if their wall-clock timestamps differ.

A Lamport clock increments a counter for a local event, includes it in outgoing messages, and on receipt sets $L_{recv}=\max(L_{local},L_{msg})+1$. If A causally precedes B, then $L_A<L_B$. The converse fails. Independent processes can have counters 1 and 5. With a tie-breaker, the counters give a common processing order. They cannot identify every concurrent pair of writes. See [Lamport, Time, Clocks, and the Ordering of Events](https://lamport.azurewebsites.net/pubs/time-clocks.pdf).

TủĐề can serve enrollment confirmations from the primary. As reads grow, return a minimum version after each write. Route the next read to a replica that has reached that version, or wait briefly and fall back to the primary. An LSN token must cover the commit, belong to a valid log history, and survive revalidation after failover. Sampling before commit may miss the commit record itself. Caches must honor the token too. Pinning reads to the primary for exactly two seconds is a heuristic that can fail during an incident.
