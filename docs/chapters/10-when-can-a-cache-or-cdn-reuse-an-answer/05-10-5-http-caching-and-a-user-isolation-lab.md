
<a id="sec-10-5"></a>

### 10.5. HTTP caching and a user isolation lab

A shared cache serves multiple people. Its key must distinguish the resource, relevant parameters, representation and access scope. Under [RFC 9111, sections 3 through 5](https://www.rfc-editor.org/rfc/rfc9111), `Vary: Accept-Language` signals that the request language affects selection. If the origin varies a response by a header the CDN ignores, another user may receive the wrong content. Including every cookie can eliminate most reuse.

| Directive or field | Meaning |
|---|---|
| `public, max-age=60, s-maxage=300` | For suitable content, the shared freshness lifetime is 300 seconds and the browser lifetime is 60. Accumulated age counts against both |
| `private` | With no arguments, shared caches must not store the response |
| `no-cache` | With no arguments, storage is allowed but reuse requires successful validation |
| `no-store` | Instructs caches to avoid storage. Previously delivered bytes remain accessible. Enforce authorization separately |
| `ETag`, `If-None-Match` | The client supplies a validator. For a matching GET, a 304 permits reuse of the stored body at the cost of a round trip |
| `Age` | Estimated HTTP response age. Replica lag and business data age need separate measurements |

Under [RFC 9111 §4.2](https://www.rfc-editor.org/rfc/rfc9111.html#section-4.2), a response is fresh when its freshness lifetime **exceeds** its current age. In seconds, let $t_s$ be the time the cache sent its upstream request, $t_r$ the response arrival, $t_n$ the reuse decision, $D$ the Date timestamp and $A$ the incoming Age (zero if absent). With a valid Date, the conservative calculation in §4.2.3 is

$$
age=\max\{\max(0,t_r-D),\ A+(t_r-t_s)\}+(t_n-t_r).
$$

The first estimate uses wall clocks. The second adds the round trip to the age reported upstream. The RFC also permits using this second estimate alone for age on arrival. Finally add local residence time. For $D=100$, $t_s=135$, $t_r=137$, $A=40$, $t_n=160$, the conservative age is $\max(37,42)+23=65$ seconds. Under the 60/300 policy the browser sees a stale response that may still be fresh at the CDN. Revalidation can save bytes even when it contacts the next layer.

For public content that tolerates staleness, [RFC 5861](https://www.rfc-editor.org/rfc/rfc5861) defines `stale-while-revalidate` for background validation and `stale-if-error` for certain failures. Both windows start when freshness ends. For example, `max-age=60, stale-while-revalidate=30` may allow serving a 75-second-old copy during refresh. Check CDN support and mandatory revalidation rules. A refresh may only begin when a request arrives.

[RFC 9111 §3.2](https://www.rfc-editor.org/rfc/rfc9111.html#section-3.2) restricts shared reuse after requests with Authorization, though specific directives can permit it. Cookies alone provide no isolation guarantee. Specify where sensitive responses may live, who may read them and when to check. [RFC 9110 §13.2.1](https://www.rfc-editor.org/rfc/rfc9110.html#section-13.2.1) places HTTP precondition evaluation after ordinary request checks. Even a matching ETag requires the usual authorization.

**Lab.** Use accounts A and B from different schools, a public exam in two languages and a private exam visible only to A. Send GETs through the CDN as A, A, B and an anonymous user. Repeat in reverse with a cold cache. Record status, body hash, `Age`, cache status when available and origin request count. Try a conditional request with A's ETag, a byte range and a request just after A loses access. B must never receive private content or a 304 authorizing reuse of a copy B may no longer read. If the edge cannot enforce access before reuse, bypass shared caching for this resource.

**Exercise.** A local cache hits 60% of the time. Redis hits on 80% of the rest. At 5,000 lookups/s, how many database queries run if each final miss triggers two? Can you predict the result of disabling only the local cache?

The baseline is $5000\times0.4\times0.2\times2=800$ queries/s. The estimate of 2,000 queries/s after removal assumes Redis keeps the same hit ratio. Its key mix, network load and eviction behavior may change. Measure again.
