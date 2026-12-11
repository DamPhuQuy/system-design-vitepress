
<a id="sec-6-3"></a>

### 6.3. Sessions, proxy configuration, and health checks

An application tier is stateless between requests when any suitable node can handle the next request correctly. Nodes can hold rebuildable caches, pools, buffers, and connection state. To test that claim, list what disappears when you remove a node.

- Server-side sessions need shared storage or a recovery mechanism. The existing database may suffice. Sticky sessions try to return a user to the same node, which can skew traffic and still leaves the question of node loss.
- Self-contained tokens allow some local checks. Plan expiry, key rotation, revocation, and permission changes. A token can carry stale permissions.
- A file stored on one node can yield 404 on another. Store persistent files under an appropriate durability guarantee. A scheduled job running on every replica can also duplicate effects. Assign jobs explicitly and make replay safe.

Place this Nginx example in the `http` context. Both service names must resolve inside the isolated lab network. The example uses internal HTTP and preserves the request URI. Keep the test port private and check the configuration with `nginx -t` before loading it.

```nginx
upstream tude_api {
    zone tude_api 64k;
    server app1:8080 weight=2 max_fails=2 fail_timeout=10s;
    server app2:8080 weight=1 max_fails=2 fail_timeout=10s;
    keepalive 16;
}

server {
    listen 8080;
    location /api/ {
        proxy_pass http://tude_api;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_next_upstream off;
        add_header X-Lab-Upstream $upstream_addr always;
    }
}
```

Remove the diagnostic response header before public use. The proxy overwrites the forwarded IP with its immediate peer, which could be a CDN. If the application needs the original client address, accept it only from explicitly trusted proxy networks. Restrict direct access to the application and configure Nginx's [real IP module](https://nginx.org/en/docs/http/ngx_http_realip_module.html) with the correct trusted ranges and header. A client can forge `X-Forwarded-For` when it reaches a proxy that blindly appends or trusts the supplied value. Test by sending a fake header from an untrusted client and checking that authorization, rate limits and audit logs still use the actual peer. The `keepalive 16` setting caps cached idle upstream connections per worker. Active connections can exceed 16.

The example uses passive failure detection. Nginx observes qualifying failures in real traffic through `max_fails` and `fail_timeout`. It never polls `/ready` here. Disabling a second upstream attempt makes the first error visible. Two qualifying connection failures within ten seconds can take the upstream out of rotation for ten seconds. An app that accepts TCP and replies with HTTP 503 behaves differently. With `proxy_next_upstream off`, that status alone does not count as a connection failure. Test both cases. See the [upstream module](https://nginx.org/en/docs/http/ngx_http_upstream_module.html) and [proxy_next_upstream](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_next_upstream).

These health checks have different consequences even if you use Compose.

| Question | Action | Common mistake |
|---|---|---|
| Has startup finished? | Allow a bounded initialization period | Repeatedly killing a process while it loads data |
| Is the instance ready for traffic? | Temporarily remove an unready target | Withdrawing every node when an optional dependency fails |
| Can the process still make progress? | Restart on evidence of a stall that restarting can fix | Restarting all apps during database slowness and reopening connections at once |

For active probes, suppose a check starts every $I$ seconds on a fixed schedule. Each failed check takes $d<I$ seconds. A persistent fault causes every check started afterward to fail. Ignore checks already in progress. If detection requires $k$ consecutive failures, the first probe starts within $I$ seconds. Another $(k-1)I$ elapses before the last probe starts, followed by $d$ for its result. The detection interval is approximately $[(k-1)I+d,kI+d]$.

With $I=5$, $k=3$, and $d=1$, expect 11 to 16 seconds plus routing propagation. Measure actual behavior because scheduling and probe policies vary. See [Kubernetes probes](https://kubernetes.io/docs/concepts/configuration/liveness-readiness-startup-probes/).
