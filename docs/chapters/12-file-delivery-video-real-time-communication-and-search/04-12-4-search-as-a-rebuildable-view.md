
<a id="sec-12-4"></a>

### 12.4. Search as a rebuildable view

Filtering exams by school, subject and semester often needs only typed columns, an appropriate index and stable pagination. For content search, an *inverted index* maps normalized terms to documents containing them. PostgreSQL supports [GIN for full-text search](https://www.postgresql.org/docs/current/textsearch-indexes.html). Test real Vietnamese queries with and without accents, course codes, compound words and synonyms. Accent folding may improve coverage while conflating meanings. Keep the original for display and consider boosting exact matches.

Suppose the sorted document IDs for “mạng” (network) are $[1,3,4,8]$ and those for “máy” (machine) are $[2,3,8]$. To evaluate AND, discard the smaller current ID because it cannot match the remainder of the other list. On equality, record the match and advance both. The result is $[3,8]$. At least one pointer advances per step, so the scan takes time linear in the combined list lengths. Exact phrase search also needs term positions or a text recheck. Choosing the best document requires scoring. See [PostgreSQL text parsing and ranking](https://www.postgresql.org/docs/current/textsearch-controls.html).

For several AND terms, starting with selective terms often shrinks intermediate results. If “CTDICH-2026” uniquely identifies a course, a normalized code field may be faster and more precise than tokenization. Someone who remembers only “dịch chương trình” (program translation) may need synonyms, word order and title weighting. Test real queries. When tuning [BM25 in Elasticsearch](https://www.elastic.co/docs/reference/elasticsearch/index-settings/similarity), consider why rare terms often distinguish documents, why repeated terms yield diminishing gains and how field length affects normalization. Compare a short exact title, a long relevant document and a document full of meaningless repetition. A ranking score has no default interpretation as a probability of relevance.

Adopt a separate search engine when you can demonstrate a quality, feature or load limit. Keep the database authoritative. Send versioned changes through an outbox, update or delete by ID and retain version markers to reject older events. Measure from commit until the public API returns the change. [Elasticsearch explains near-real-time visibility](https://www.elastic.co/docs/manage-data/data-store/near-real-time-search). A write can finish before refresh makes it searchable. Forcing refresh on every write has a cost.

Visibility lag includes publication delay, consumer wait, processing, index visibility and downstream caches. Write a timestamped probe and query until the correct version appears. With two-second polling and monotonic visibility, the transition lies between the last miss and first hit. Report timed-out probes too. Test deletion and revocation separately. Filter permissions before returning titles, snippets, suggestions or aggregate counts. Checking only file downloads can expose private titles.

**Rebuild during writes.** Pair a consistent snapshot with a change log position, or retain changes starting before the snapshot and use versions to handle overlap. Build a new index from the snapshot, catch up by replaying changes, then verify sample queries and deletions. Switch the read pointer atomically where supported. Keep the old index current or retain replay capacity throughout the rollback window.

**Evaluate retrieval.** Ask learners to judge relevance for a query set. Separate course codes, exact titles and ambiguous requests. For each query, let $G$ be known relevant documents visible to that user and $R_k$ the IDs in the first $k$ results or fewer. Count empty ranks as misses. For $k>0$ and a nonempty query set $Q$,

$$
P@k=\frac{|R_k\cap G|}{k},\qquad
Recall@k=\frac{|R_k\cap G|}{|G|},\qquad
MRR@k=\frac{1}{|Q|}\sum_{q\in Q}RR_q.
$$

$RR_q$ is the reciprocal rank of the first relevant result within the cutoff, or zero if none appears. Report unanswerable queries separately because recall is undefined for empty $G$. If judgments cover only a narrow candidate pool, qualify recall accordingly. Here unjudged results receive no credit. Check how tools handle unjudged items and denominators before comparing [ranking metrics](https://www.elastic.co/docs/reference/elasticsearch/rest-apis/search-rank-eval).

Suppose four papers are relevant and ranks 2 and 5 are correct in the top five. P@5 is 0.4, recall@5 is 0.5 and RR is 0.5. If a second query has no correct result in its top five, MRR@5 over both queries is 0.25. Moving the first correct result from rank 2 to 1 improves RR while leaving P@5 unchanged. Use MRR when someone wants one particular paper quickly. Recall matters when gathering a collection. Also track latency, cost and unauthorized results. Even one unauthorized result warrants investigation.

**Graded relevance.** For document or post recommendations, judges might rate each result $g_i$ from 0 to 3 at rank $i$. One convention for [normalized discounted cumulative gain (nDCG)](https://www.elastic.co/docs/reference/elasticsearch/rest-apis/search-rank-eval) uses exponential gain and discounts lower ranks.

$$
DCG@k=\sum_{i=1}^k \frac{2^{g_i}-1}{\log_2(i+1)},\qquad
nDCG@k=\frac{DCG@k}{IDCG@k}.
$$

Compute the ideal score $IDCG$ by sorting **all eligible judgments for the query** by decreasing relevance and taking the first $k$, padding with zeros. Report the number of queries with $IDCG=0$ and specify how you handle them before averaging. With exactly three candidates returned in grade order $[1,3,0]$, at $k=2$ we get $DCG=1+7/\log_2 3\approx5.4165$, $IDCG=7+1/\log_2 3\approx7.6309$ and nDCG about 0.710. If all positive grades count as relevant, swapping the first two leaves P@2 and RR unchanged but raises nDCG to 1. Some tools use linear gain. Match conventions before comparing scores.

Compare two rankers on identical queries and permissions. Pool candidates and hide their source from judges. Examine paired query differences, including rare groups, before averaging. Reserve a final evaluation set during tuning. Raw clicks reflect position and popularity. Misleading titles may raise clicks, so also check whether users find the right document and finish their task. Choose one primary metric that matches that goal. Graded ranking adds value when judges can meaningfully distinguish levels of relevance.
