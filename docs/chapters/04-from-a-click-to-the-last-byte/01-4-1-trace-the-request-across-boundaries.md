
<a id="sec-4-1"></a>

### 4.1. Trace the request across boundaries

Suppose an edge proxy accepts the connection near the student. It forwards the request to the origin, where Nginx runs on a VPS and the application reads PostgreSQL. Each hop can have its own connection, protocol, and timeout.

```mermaid
sequenceDiagram
  participant C as Browser
  participant E as Edge proxy
  participant N as Nginx
  participant A as Application
  participant D as PostgreSQL
  C->>E: GET exam list
  E->>N: Forward to origin
  N->>A: Select a process
  A->>D: Acquire connection and query
  D-->>A: Return rows
  A-->>N: Status and JSON
  N-->>E: Forward response
  E-->>C: Deliver bytes
```

1. The browser needs an address. On a cache miss, a recursive DNS resolver may consult root, top-level domain, and authoritative servers. A and AAAA records give IPv4 and IPv6 addresses. A CNAME points to another name. The time to live (TTL) normally limits how long a resolver caches an answer. DNS never sees `/api/documents`. If Cloudflare only handles DNS, HTTP traffic may go straight to Nginx. With proxying enabled, the address usually belongs to an edge server.
2. The host selects a route and an interface. In a typical two-subnet network, `10.0.1.20/24` needs a router to reach `10.0.2.30`. Network address translation (NAT) can rewrite addresses and ports. Many students may share a public IP, which makes it a poor account identifier.
3. For HTTPS over TCP, the peers establish TCP and negotiate TLS. The client checks the certificate chain and hostname. The ALPN extension lets the peers agree on an application protocol such as HTTP/2. TLS protects the segment between its endpoints. If a proxy decrypts the request, configure encryption and origin verification separately on the next hop. Reusing an existing connection avoids much of the setup cost.
4. The kernel buffers incoming bytes. The proxy reads the request, selects an upstream, and may wait for a free connection. The application checks permissions and may wait for a thread, CPU time, a database connection, or a lock. A request that waits 800 ms for a lock might consume only a few milliseconds of CPU.
5. The server can stream the response or buffer it. The client receives the first byte, reads the content, decodes it, and displays it. Depending on the task, measure when the list appears, when the reader can show the first PDF page, or when the entire file arrives.

Mark where TLS ends, where authentication happens, and who can see plaintext on your own diagram. See [DNS, RFC 1034 §4](https://www.rfc-editor.org/rfc/rfc1034.html#section-4) and [TLS 1.3, RFC 8446 §2](https://www.rfc-editor.org/rfc/rfc8446.html#section-2).

#### Moving from a VPS to a cloud network

A virtual private cloud (VPC) lets you configure address ranges, routes, and access policies. A subnet occupies part of the range. An IPv4 CIDR prefix of length $p$ leaves $32-p$ bits, or $2^{32-p}$ addresses. Splitting `10.0.0.0/24` yields `10.0.0.0/25` and `10.0.0.128/25`, each with 128 addresses. AWS normally reserves five addresses per IPv4 subnet, leaving 123 in each half. Allow for temporary instances during deployments. Avoid overlapping ranges if you plan to connect networks through a VPN. See [CIDR, RFC 4632](https://www.rfc-editor.org/rfc/rfc4632.html), [VPCs](https://docs.aws.amazon.com/vpc/latest/userguide/what-is-amazon-vpc.html), and [AWS subnet sizing](https://docs.aws.amazon.com/vpc/latest/userguide/subnet-sizing.html).

A small deployment might accept public HTTPS at the proxy, restrict the app to connections from that proxy, and allow only the app and authorized administrators to reach PostgreSQL. Test each hop from the relevant host or container.

| Question | Possible failure | Linux check |
|---|---|---|
| Where does the name resolve? | The app uses `localhost` for a database in another container | Run `getent hosts db` in the app environment |
| Is there a route in both directions? | The destination subnet lacks a return route | Run `ip route get 10.0.0.130` at the source and check the reverse route at the destination |
| Can the client reach a listener on the intended interface and port? | The database binds only to loopback or a network policy blocks traffic | Inspect network rules, run `ss -ltn` at the destination, and connect from the source with an authorized client |
| Can the client authenticate the server and access the data? | The app connects by IP to a certificate for a hostname, or its database role lacks privileges | Inspect handshake errors, check the hostname, and try a minimal operation with the app account |

Routes select the next hop. Firewalls and security groups decide which flows to allow. NAT translates addresses and often lets private hosts initiate outbound connections. A successful ping tells you little about TCP access to the database port. A failed ping may simply mean the network blocks ICMP.

**Why do some users still reach the old origin after a DNS change?** Existing connections can stay open. Lowering the TTL during a cutover leaves earlier cached answers on their original timers. Resolvers can even cache the absence of a name or serve expired data during some failures. Prepare the new origin first, lower the TTL in advance if necessary, watch both destinations, and keep writes consistent while traffic overlaps. See [negative caching, RFC 2308](https://www.rfc-editor.org/rfc/rfc2308.html) and [serving stale data, RFC 8767](https://www.rfc-editor.org/rfc/rfc8767.html).
