
<a id="sec-22-5"></a>

### 22.5. What evidence would justify a switch?

| Start with | Reconsider when |
|---|---|
| PostgreSQL for relationships, changing queries, and multi-row transactions | Stable key lookups hit a measured limit and another store meets the consistency contract |
| HTTP/JSON with schemas and defined errors | Serialization or streaming needs justify another interface such as gRPC, with compatibility and debugging covered |
| Modules deployed together | Independent releases, resource isolation, or fault containment justify service boundaries and on-call costs |
| Compose with rebuilds, health checks, limits, and rollback | Host count and rollout frequency create measurable manual errors and someone can run an orchestrator |
| A cost comparison of self-managed and managed services | Recovery drills, quotas, access, exit costs, or staffing change the result |

For cloud practice, map compute, private networking, firewall rules, identity, storage, queues, monitoring, and billing. Trace public HTTPS ingress, private database traffic, the workload identity allowed to read a specific bucket, and the admin path. Test access from a location that should fail. An emulator helps test SDK contracts and reproducible failures. Verify real permissions, quotas, latency, failure domains, and charges in a representative environment.
