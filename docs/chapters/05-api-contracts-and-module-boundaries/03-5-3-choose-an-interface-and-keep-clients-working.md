
<a id="sec-5-3"></a>

### 5.3. Choose an interface and keep clients working

- Resource-oriented HTTP with JSON works well when browser access, command-line inspection, and HTTP semantics matter. Document schemas, authentication, statuses, and example errors with [OpenAPI](https://spec.openapis.org/oas/v3.1.1.html). Measure payload size and network round trips before tuning serialization.
- Schema-based RPC such as gRPC supports generated clients across languages and streaming. Account for schema evolution, proxy support, deadlines, and cancellation. A remote operation can finish after its caller times out. See [gRPC deadlines](https://grpc.io/docs/guides/deadlines/) for the distinction between deadline expiry, cancellation, and stopping work in application code.
- GraphQL can help when clients need different fields and relationships and coordinating endpoints is expensive. Bound depth, collection sizes, and query cost. Check access to the underlying data. One request can generate hundreds of subqueries.
- Events let a producer tell several consumers that something happened. Specify event identity, schema ownership, ordering scope, and replay behavior. If a student needs an immediate seat decision, keep the deciding operation short and return a clear outcome.

Count calls inside the service too. Fetching 20 documents and looking up each author separately costs 21 database calls, the *N+1* problem. At 3 ms each in sequence, that takes 63 ms. Batching authors might reduce it to two calls. A join can do it in one but can repeat data in a one-to-many relationship. Compare rows, bytes, plans, and the consistency available across separate queries.

To rename `name` to `display_name`, add the new field compatibly, teach readers to handle both, keep values consistent during migration, and track old clients before removing the field under the published policy. Even an added field can break a strict parser. A new enum value can break exhaustive client logic. Test old clients against the new server. Test the reverse pairing too if rolling deployment or rollback can expose it.

Wire compatibility, source compatibility, and unchanged meaning are independent. Changing a numeric `duration` from seconds to milliseconds leaves parsing intact but can make an old client wait a thousand times too long. Add a field with explicit units, preserve the old field during migration, and compare values on a shared fixture. In binary Protobuf, field numbers identify fields on the wire. Reserve deleted numbers so old messages cannot acquire the wrong meaning. Keeping a number while renaming a field can still break source code and JSON. See [Google AIP-180](https://google.aip.dev/180) and the [proto3 guide](https://protobuf.dev/programming-guides/proto3/).

**Exercise.** A list endpoint introduces optional pagination and defaults to 20 rows. Every old JSON field remains. How could an old synchronization client lose data?

**Answer.** A client that treats the response as the full catalog might delete every local item absent from page one. Preserve the old behavior during migration or version the API. Test more than one page. Reconcile deletions only after traversing a complete, consistently defined result set.
