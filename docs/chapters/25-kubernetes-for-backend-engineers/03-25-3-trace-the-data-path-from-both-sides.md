
<a id="sec-25-3"></a>

### 25.3. Trace the data path from both sides

Consider an external HTTPS request and an internal worker calling the same API. The diagram shows one possible setup. Some gateways send traffic directly to Pod endpoints.

```mermaid
flowchart TD
  B[Browser] --> G[External gateway]
  W[Worker] --> S[Cluster Service]
  G --> S
  S --> P1[Ready API Pod]
  S --> P2[Ready API Pod]
  P1 --> D[(PostgreSQL)]
  P2 --> D
  E[EndpointSlices] -. eligible destinations .-> S
```

A **Service** gives a group of endpoints a stable name. With a normal ClusterIP Service, cluster DNS usually returns its virtual IP. Routing rules implemented by kube-proxy or another network implementation steer flows to backends. A headless Service can expose endpoint addresses directly through DNS. Inspect the Service type before deciding how an outdated client might behave.

Three port numbers can differ. HTTPS may arrive on 443, a proxy may call the Service on 80 and the process may listen on 8080. The Service's `port` is the client-facing port. Its `targetPort` selects the backend port, possibly by name. Declaring `containerPort: 8080` documents or names a port. The application still has to bind an address reachable through the Pod network. Binding only loopback can make a local check succeed while other Pods fail.

For a selector-based Service, the selector matches Pod labels in its namespace. EndpointSlices record endpoint addresses, ports and conditions. Look at **all** slices and the ready condition. An address may remain listed while ineligible for ordinary new traffic. Removal can take time to propagate. Existing keep-alive, HTTP/2 and WebSocket connections may stay on one backend. A three-replica deployment can therefore show a busy Pod and two quiet ones. Compare connections, active requests and per-Pod latency before changing replica count.

A NodePort exposes a port through eligible node addresses. A LoadBalancer Service requests an external implementation where supported. For HTTP routing by host or path, an Ingress or Gateway API resource needs a compatible controller. A route object alone cannot open a path through cloud firewalls, obtain a usable address or guarantee valid TLS. The Ingress API is frozen. For new routing features, evaluate Gateway API support in your environment. Check route acceptance, resolved references and the actual client response.

#### Trace a failed connection in order

| Observation from the failing caller | Next comparison |
|---|---|
| Name fails to resolve | Check namespace, resolver and DNS egress. Compare the short name with `api.team.svc` and the cluster's actual DNS suffix |
| Name resolves, connection fails | Inspect Service port, EndpointSlices and readiness. Compare a known ready Pod IP at the target port from the same caller |
| Pod IP works, Service fails | Check selector, port mapping, Service routing and network policy behavior |
| Internal Service works, public URL fails | Check gateway host, path rewrite, TLS, public DNS, firewall and load balancer health |
| Both connect but results differ | Compare identity, headers, revision, cache key and downstream access before blaming networking |

An intermittent failure can vanish when a diagnostic Pod uses different labels or credentials. Start from the original caller when authorized. A `kubectl port-forward service/...` session selects a Pod and tunnels through the administrative path. A successful tunnel leaves ordinary Service routing and public ingress untested.

See [Services](https://kubernetes.io/docs/concepts/services-networking/service/), [EndpointSlices](https://kubernetes.io/docs/concepts/services-networking/endpoint-slices/), [Ingress](https://kubernetes.io/docs/concepts/services-networking/ingress/) and the [Service debugging guide](https://kubernetes.io/docs/tasks/debug/debug-application/debug-service/).
