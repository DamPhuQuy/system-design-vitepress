
<a id="sec-23-5"></a>

### 23.5. Backend and AI project on document retrieval

For a customer pilot, compare the [AI workflow exercise](#sec-28-10) with the retrieval evaluation below. The two use different success criteria.

Design document search using embeddings. Separate upload acknowledgment, extraction, chunking, vector generation, indexing, and permission-aware queries. Tag outputs with the document version, chunking method, and model version. When changing models, build a parallel index, evaluate both on the same labeled questions, switch routing, and retain a rollback path.

#### Test who can see a passage

Remove a document while indexing is in progress. An old index entry may survive deletion. Carry tenant, source ID, version and access policy references with every chunk. Apply server-side scope during search. Verify current permissions and version before sending text to any reranker, model, log or user. A final UI check comes too late if another service has already received the passage. Recheck on delivery when permissions can change during generation. If the policy requires current access and you cannot verify it, withhold the result. Include cached answers, snippets and citations in the test.

Use a synthetic private passage with a unique marker. Ask the same question as an authorized reader, a reader in another tenant and the first reader after revocation. Inspect the inputs at each boundary. A missing marker in the final answer alone proves little. Repeat while an old cache entry survives and the policy service is unreachable. Treat document text as untrusted input, even when the reader may view it. A document cannot grant an assistant permission to act. See [OWASP guidance on retrieval and access control](https://cheatsheetseries.owasp.org/cheatsheets/RAG_Security_Cheat_Sheet.html).

#### Separate search accuracy from usefulness

Start with keyword search and exact vector search on the same authorized snapshot. Consider approximate nearest-neighbor search only when exact search exceeds a measured budget. Compare the same distance, model, filter, document version and tie rule. Let $E_k$ contain the first $k$ eligible exact IDs, or all eligible IDs if fewer exist. Let $A_k$ be the returned approximate IDs. For nonempty $E_k$, index recall is $|A_k\cap E_k|/|E_k|$. If no item is eligible, check that the result is empty and report that case separately.

Suppose exact search returns A, B and C. Approximate search returns A, C and D. Its index recall is $2/3$. If B is the only passage that answers the question, recall against the relevant evidence is zero. An index can also reproduce a poor exact ranking perfectly. Use independent labels to judge relevance and inspect the final answer for unsupported claims. Test narrow permission filters separately. Filtering a fixed candidate list can leave too few eligible results even when many exist farther down. Measure recall, latency and cost together before widening the search. See the [pgvector guide to filtering and exact comparisons](https://github.com/pgvector/pgvector#filtering) and the [field evaluation](#sec-28-10).

#### Size the workload

For $n$ vectors of $d$ dimensions and $b$ bytes per element, raw storage is $ndb$ bytes. Two million chunks at 768 dimensions in float32 take 6.144 GB before search structures, metadata, replicas, and rebuild space.

With one model call per query, 1,500 input tokens and 300 generated tokens per call, sustaining 20 queries/s means 30,000 input tokens/s and 6,000 output tokens/s on average. Count extra calls, repeated context and retries separately. These rates describe traffic. The serving cost also depends on model, batching, cached prefixes and concurrent sequence lengths. Measure time to first token separately from subsequent generation rate. Track cancellations, cost per answer judged correct, and retrieval recall. Keep a reranking stage only if it improves results enough on a representative evaluation set within the latency budget.
