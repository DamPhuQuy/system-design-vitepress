
<a id="sec-8-4"></a>

### 8.4. Explain CAP with one read

After the two-node argument, work through [a partition with a live old writer](#sec-8-7).

X and Y both hold 0. A network partition separates them indefinitely. X completes a write of 1. After the response, an independent client starts a read on Y, carrying no information from X. From Y's perspective this execution looks identical to one where X never received a write. Returning 0 is wrong in the first execution. Returning 1 is wrong in the second. Waiting for reconnection or refusing the read gives up the promise that every live node eventually serves a valid result.

This is the CAP argument for a read/write register in an asynchronous system subject to partitions. C means linearizability. A requires every request at a nonfailed node to receive a valid response eventually. A monthly success rate of 99.9% measures something else. P allows messages between groups to go missing.

Decide per operation. For a class with one seat left, a node that cannot establish its right to allocate the seat may temporarily refuse. For view counts, nodes can accept local updates if the system can merge them and handle duplicates.

Even on a healthy network, waiting for a remote acknowledgment can add latency in exchange for stronger guarantees. PACELC prompts you to examine both partitioned and normal operation. See [Gilbert and Lynch, Perspectives on the CAP Theorem](https://dspace.mit.edu/entities/publication/dfcb6512-af44-4fc9-8e8b-1a8f28f1b53a).
