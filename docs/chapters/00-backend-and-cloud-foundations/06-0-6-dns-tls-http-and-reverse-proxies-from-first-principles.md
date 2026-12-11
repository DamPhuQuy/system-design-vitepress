
<a id="sec-0-6"></a>

### 0.6. DNS, TLS, HTTP and reverse proxies from first principles

[Part 0](#sd-0) · [Contents](#contents)

Consider `https://papers.example:8443/api/exams?course=DSP#week2`. The scheme selects HTTPS. The hostname is `papers.example`, and the explicit port is 8443. The path and query identify what the client wants. The fragment `#week2` stays with the client. The example name is reserved for documentation. The labs below use a real public DNS name or supply a local address explicitly.

#### Who answers a DNS question?

The Domain Name System (DNS) distributes records about names across a hierarchy of servers. A program often asks the operating system to resolve a name. Local configuration may consult a hosts file, caches, and a small DNS client called a stub resolver. Browsers can also use separate caches or resolvers. The stub normally sends a recursive request to a configured resolver, asking it to return an answer or an error.

On a lookup with no cached answers or delegations for `www.example.org.`, the recursive resolver can perform several iterative queries. The final dot denotes the root of the DNS hierarchy.

1. A root server returns a referral to servers for `org.`.
2. A server for `org.` refers the resolver to authoritative servers for `example.org.`. Referrals can include addresses needed to reach those servers.
3. An authoritative server supplies records for the name, an alias to follow, or information that the requested data is absent.
4. The recursive resolver returns the result and can cache records under their respective TTLs. Cached delegations often let later queries skip steps.

A server is authoritative for a zone when it serves that zone’s published records. A recursive resolver can answer from its cache without having that authority. An A record holds an IPv4 address. AAAA holds an IPv6 address. CNAME points to another name. NS identifies a nameserver. Several records can exist for one name. A TTL is normally a cache lifetime in seconds. DNS record TTL and IP packet TTL serve different purposes. The former limits reuse over time, while routers decrement the latter as a packet travels.

#### DNS lab

Run these commands where public DNS queries are allowed. They require `dig` from the BIND tools. Answers and remaining lifetimes vary.

```bash
dig example.org. A +noall +answer +comments
dig example.org. AAAA +noall +answer +comments
dig example.org. NS +noall +answer
dig +trace example.org. A
getent ahosts example.org
```

Read an answer row from left to right as owner name, remaining TTL, class (usually `IN`), record type, and value. Repeat the first lookup. A falling TTL is consistent with caching. Resolver rotation, refreshes, and policies can change it. `+trace` follows delegations itself and may fail where direct queries to external nameservers are blocked even though the configured resolver works. `getent` shows the system's configured lookup path, which can differ from direct DNS and from a browser.

`NXDOMAIN` means the queried name does not exist in that DNS view. `NOERROR` with no requested records can mean the name exists but lacks that type. Inspect the authority section and any alias before deciding. `SERVFAIL` means the server could not complete the query. A timeout means no usable answer arrived in time. None of those observations tells you whether an HTTP listener is running.

See [DNS concepts, RFC 1034](https://www.rfc-editor.org/rfc/rfc1034.html), [DNS records, RFC 1035](https://www.rfc-editor.org/rfc/rfc1035.html), and the [BIND dig manual](https://bind9.readthedocs.io/en/stable/manpages.html).

#### How HTTPS establishes trust

Resolving a hostname gives the client a candidate destination. TLS lets it authenticate the peer for the intended name, agree on traffic keys, and detect changes to protected data. In a typical fresh TLS 1.3 connection with server certificates, several checks work together.

1. The client proposes protocol options and key exchange material. It usually sends the intended server name through Server Name Indication (SNI), allowing one address to serve several certificates. ALPN helps the peers select an application protocol such as HTTP/2.
2. The peers select parameters and derive shared secrets using the key exchange. The server sends its certificate chain and signs handshake data to prove control of the corresponding private key.
3. The client validates a certificate path to a trust anchor in its configured trust store. It checks validity dates, signatures, applicable constraints, and whether the certificate covers the intended identity, normally a DNS name in the Subject Alternative Name extension.
4. Handshake verification binds the negotiated keys to the exchange. Symmetric traffic keys then protect application records for confidentiality and integrity.

A certificate links a public key to an identity. A typical public server sends its own certificate and intermediate certificates. The client uses signatures to check that chain against a root it already trusts. The private signing key stays with its holder. A valid chain for another hostname fails the identity check. A matching name under an unknown issuer fails the trust check. A wrong local clock can make a valid deployment appear expired or premature. Ordinary server-authenticated TLS also leaves the application responsible for identifying the student and checking access. See [TLS 1.3, RFC 8446](https://www.rfc-editor.org/rfc/rfc8446.html), [SNI, RFC 6066](https://www.rfc-editor.org/rfc/rfc6066.html), and [service identity, RFC 9525](https://www.rfc-editor.org/rfc/rfc9525.html).

#### Local TLS lab with two independent failures

In a separate terminal, create a disposable certificate for `papers.test` and run an OpenSSL test server on loopback. These commands target OpenSSL 3. Keep this terminal in the temporary directory. The private key has no passphrase and belongs only in this lab.

```bash
tls_lab=$(mktemp -d)
cd "$tls_lab" || exit 1
umask 077
openssl req -x509 -newkey rsa:2048 -noenc -days 1 \
  -subj '/CN=papers.test' -addext 'subjectAltName=DNS:papers.test' \
  -keyout key.pem -out cert.pem
pwd
openssl s_server -accept 127.0.0.1:18443 -cert cert.pem -key key.pem -www
```

In another terminal, change into the directory printed by `pwd`. Run the following commands one at a time. The first and third should fail. The middle one should print HTTP 200.

```bash
curl --noproxy '*' --resolve papers.test:18443:127.0.0.1 \
  https://papers.test:18443/

curl --noproxy '*' --cacert cert.pem --resolve papers.test:18443:127.0.0.1 \
  -sS -o /dev/null -w '%{http_code}\n' https://papers.test:18443/

curl --noproxy '*' --cacert cert.pem --resolve other.test:18443:127.0.0.1 \
  https://other.test:18443/
```

`--resolve` supplies an address for this name and port while preserving the URL hostname for TLS and HTTP. The first call normally lacks trust in your self-signed certificate. The second supplies explicit trust just for that command. In the third, trust remains but the name changes. Inspect the error text because both verification failures can share a curl exit code. Turning off verification would hide the distinction. Stop the server with Ctrl+C and remove the disposable lab key and certificate when finished.

See [OpenSSL req](https://docs.openssl.org/3.0/man1/openssl-req/), [s_server](https://docs.openssl.org/3.0/man1/openssl-s_server/), and the [curl manual](https://curl.se/docs/manpage.html).

#### Read an HTTP exchange

HTTP defines requests, responses, and their meanings. In HTTP/1.1 a simple request to the local file server can look like this. A blank line ends the header section.

```http
GET /papers.txt HTTP/1.1
Host: papers.test:18080
Accept: text/plain

```

The method asks for a representation. The request target selects the path and optional query. `Host` identifies the intended authority, useful when several sites share an address. `Accept` states a preference for the response format. A server might send the following illustrative response, with a single line-feed byte after the text.

```http
HTTP/1.1 200 OK
Content-Type: text/plain
Content-Length: 16

DSP past papers
```

`Content-Length` counts body bytes, so the 15 ASCII characters plus one line feed make 16. Multibyte text can use more bytes than characters. The Python lab may report a different HTTP version and additional headers. Other framing rules apply to chunked transfer, responses without content, and newer HTTP versions. HTTP/2 and HTTP/3 change how peers transmit messages while retaining common method and status semantics.

Status classes group informational responses (1xx), success (2xx), redirects and related responses (3xx), client errors (4xx), and server errors (5xx). Interpret the specific status and the operation's contract. A 202 can leave work pending. A 404 may come from a proxy with no matching route. A generic 200 page can still contain the wrong document. Inspect the body and the responding component. See [HTTP semantics, RFC 9110](https://www.rfc-editor.org/rfc/rfc9110.html) and [HTTP/1.1 framing, RFC 9112](https://www.rfc-editor.org/rfc/rfc9112.html).

#### Insert a reverse proxy and isolate a broken hop

A reverse proxy accepts requests on behalf of an upstream service. It can select a site by hostname, send different paths to different applications, terminate TLS, and reuse upstream connections. A single client request now involves at least two connection contexts. The proxy may answer locally, fail before forwarding, or receive a valid upstream response after the client has already given up.

For an optional Nginx exercise, run the Python file server from Section 0.5 on the same host. Add this `server` block inside `http` in a disposable local Nginx configuration. Check that configuration with `nginx -t` and start or reload the lab instance using the same configuration. The example deliberately uses plain HTTP on loopback to isolate forwarding.

```nginx
server {
    listen 127.0.0.1:18081;
    server_name papers.test;

    location /files/ {
        proxy_pass http://127.0.0.1:18080/;
        proxy_set_header Host $host;
    }
}
```

```bash
curl --noproxy '*' -i http://127.0.0.1:18080/papers.txt
curl --noproxy '*' -i --resolve papers.test:18081:127.0.0.1 \
  http://papers.test:18081/files/papers.txt
```

Both requests should return the same text. The URI `/` after the upstream address replaces the matching `/files/` prefix in this simple location. Remove that trailing slash from `proxy_pass`, validate and reload, then predict the Python access log. Without a URI in this directive, the unchanged request path in this example is `/files/papers.txt`. The file server should return 404. Restore the slash and reload. Stop Python while leaving Nginx running. An upstream connection refusal will typically yield 502. A gateway that waits too long for an upstream response can return 504. Confirm the cause in the proxy error log. See [Nginx proxy_pass](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_pass).

In a real deployment, TLS can terminate at the proxy. The upstream hop then needs its own transport and trust policy. SNI helps select a certificate during TLS setup. HTTP `Host` or `:authority` helps select a site once HTTP is available. Replacing the hostname with a raw IP in a test changes more than routing. Use `curl --resolve` when you want to change only the connection address.

#### Troubleshooting exercise

A browser cannot load a document. The origin team says its process is running. Pick the next observation based on the last layer you can demonstrate.

| Last observation | Next check | What remains uncertain |
|---|---|---|
| The name fails to resolve | Compare the application lookup, `getent`, and `dig` from the same environment | Whether a reachable server exists at the intended address |
| An address resolves but connection setup times out | Inspect the selected route, return route, access policy, and destination listener with `ss` | A timeout alone cannot identify the dropping hop |
| TCP connects but TLS fails | Check the intended name, certificate chain, trust store, and clock | HTTP routing has yet to be tested |
| The proxy returns 404 | Compare the requested host and path with the upstream access log | Whether the proxy matched a route or the app lacked a resource |
| The proxy returns 502 or 504 | Correlate proxy errors with connection and response times at the upstream | Whether the upstream completed a write despite the client error |

**Check your reasoning.** The public hostname resolves correctly. The browser receives 502. From the proxy container, `curl http://127.0.0.1:18080/papers.txt` reports connection refused. From the application container, the same command returns 200. Do you need a new certificate?

**Answer.** The evidence points first to the upstream address. The commands targeted different loopback interfaces. From the proxy, resolve the application service name and test its internal port. In the application container, verify that the process listens on the intended reachable interface and that network policy permits the proxy. Retest the public path and correlate both logs. Chapter 4 uses the same boundaries to explain why a successful request can still be slow.
