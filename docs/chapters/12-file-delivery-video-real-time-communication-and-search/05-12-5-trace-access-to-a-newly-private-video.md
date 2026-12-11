
<a id="sec-12-5"></a>

### 12.5. Trace access to a newly private video

An instructor makes a public video private. Thirty seconds later, search still shows its title, chat retains the link and the CDN returns an old segment. Write the exact revocation promise, identify every copy and propose a test.

**One solution.** Distinguish new access decisions, credentials already issued and copies outside your control. If every new read must be blocked immediately after commit, an offline check on a URL valid for another 15 minutes cannot meet the promise. Check current authorization on every path or revise the promise. If some lag is acceptable, budget for event propagation, permission caches, credential lifetime and clock skew. Deleting the playlist can leave segments directly accessible. Search results may survive index deletion in caches and suggestions. In chat, consider storing references and generating previews under current permissions.

Using a newly revoked account, try old URLs, manifests, segments, conditional requests, byte ranges, direct origin access and search across multiple edges. For each path record the last successful access and the first sustained denial, along with probe resolution. Delay the consumer and repeat. Report search visibility separately from download authorization so that a slow index and an access failure remain distinguishable.
