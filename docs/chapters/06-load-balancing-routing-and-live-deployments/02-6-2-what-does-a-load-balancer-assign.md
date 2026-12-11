
<a id="sec-6-2"></a>

### 6.2. What does a load balancer assign?

A forward proxy acts for callers. A reverse proxy accepts traffic for servers behind it. Nginx can terminate TLS, limit request sizes, route traffic, and balance load. An API gateway often applies shared policies such as token checks, quotas, and version tracking across APIs. With one backend, list the missing functions before adding a gateway.

- A transport-layer (L4) balancer usually selects a destination per flow using the protocol, source and destination addresses, and ports. A TCP connection assigned to A normally stays there. Some devices inspect handshake metadata. The HTTP path remains hidden inside an encrypted HTTPS payload.
- An application-layer (L7) proxy can inspect the application protocol after decryption where needed. It can route individual requests by host, path, or header. Account for processing costs, certificate management, and trust in forwarded headers. Trust client addresses only when a known proxy sets or verifies them. Restrict direct origin access if the edge enforces policy.

One HTTP/2 client can send thousands of requests through one connection to a single backend behind L4 balancing. An L7 proxy that routes individual requests can spread those streams across backends. For long two-way sessions, weight changes usually affect new sessions first. Compare connections, requests, bytes, and busy time per node.

| Algorithm | When it helps | What can skew the result |
|---|---|---|
| Round robin | Similar nodes, short jobs of similar cost | One node happens to receive expensive work |
| Weighted round robin | Nodes have known differences in sustainable capacity | The workload changes or one node slows down |
| Least connections | Session durations vary and active counts reflect work | Idle sessions or multiplexed streams distort the signal |
| Key hashing | Locality or deliberate session affinity matters | Hot keys, shared public IPs, or membership changes |

If A sustains 300 requests/s and B sustains 150 for the same mix, weights of 2 and 1 should send roughly 200 and 100 at a total of 300. An even split puts B at its limit while A has spare capacity. If A fails, B still falls short by 150 requests/s.

#### How does the balancer find its targets?

Service discovery maps a logical name such as `tude-api` to serving addresses. Identify who updates membership, who reads those changes, and who selects the target for each call. A Compose service can keep its name when the container IP changes. A client that resolves only at startup may keep using the old address. Existing TCP connections also keep their original peers.

- For two stable addresses and infrequent deployments, a static list with a tested reload procedure may suffice.
- If containers change often, check how the proxy or client resolves names again, refreshes its connection pool, and behaves when no target is ready. Lowering the TTL helps only if the client looks up the name again.
- In Kubernetes, a Service can present a logical endpoint in front of changing Pods. When the Service exists but traffic fails, inspect EndpointSlices and readiness. Some service configurations leave address selection to clients.

See [Docker Compose networking](https://docs.docker.com/compose/how-tos/networking/) and [Kubernetes Services](https://kubernetes.io/docs/concepts/services-networking/service/). In a test environment, replace one replica and measure the time from the address change to the first successful request at the new IP.
