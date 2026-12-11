
<a id="sec-5-1"></a>

### 5.1. Turn behavior into a testable contract

An API specifies the data callers exchange, the effects they can expect, and the failures they must handle. An HTTP endpoint combines a method with a path pattern. The same path might accept GET for reads and PATCH for edits.

Suppose TủĐề allows one active enrollment per student per class. The server derives the student ID from the authenticated identity. Only an authorized student or administrator can view the record. The table gives one possible HTTP and JSON contract for web and mobile clients.

| Operation | What the caller can conclude | What to test |
|---|---|---|
| `GET /documents?course=DSP&limit=20` | The page contains documents the caller may read | Tied publication times, revoked access, oversized limits |
| `POST /classes/42/enrollments` with an idempotency key | `201` and `Location` confirm a durable enrollment under the agreed policy. `409` with a domain error means the class is full | Simultaneous requests, lost response after commit, same key with different content |
| `GET /classes/42/my-enrollment` | The result meets the stated freshness guarantee for the caller's enrollment | Read immediately after enrollment from a lagging replica |
| `POST /exports` | Under this contract, `202` means the server recorded the job durably and supplied a status URL | Worker stops immediately, job expires |
| `PATCH /documents/7` with `If-Match` | Update only if the version matches. Return `412` for a failed condition | Two editors start from the same version |

HTTP 202 alone means the server accepted work for processing. To promise recovery, persist the intent before replying and provide a way to resume after failure. Tell callers when the status record expires.

A *safe* method has read semantics. Logging a visit is compatible with that promise. Using GET to cancel an enrollment could let a link preview cancel someone's seat. An *idempotent* method has the same intended server effect when repeated as when performed once. A first DELETE might return 204 and the next 404. The resource stays deleted. PUT suits a client that knows the resource identifier and supplies the desired replacement state. A POST that creates a new operation usually needs explicit replay handling. See [RFC 9110 §9](https://www.rfc-editor.org/rfc/rfc9110.html#section-9) and [If-Match](https://www.rfc-editor.org/rfc/rfc9110.html#section-13.1.1).

#### Two edits based on the same version

Lan and Quý both read a document with `ETag: "v7"`. Lan changes the title and sends `If-Match: "v7"`. This example assumes a fixed representation format and a version that changes whenever the representation changes, so the version can supply a strong entity tag. After authentication and authorization, PostgreSQL can check the version and write atomically.

```sql
UPDATE documents
SET title = $1, version = version + 1
WHERE id = $2 AND version = $3
RETURNING id, version, title
```

If Lan commits first, Quý's edit to a different title cannot overwrite version 8 using version 7. If the isolation level yields a serialization failure, handle it and reevaluate the condition. An update affecting zero rows can also mean the document disappeared. Check existence and permissions before choosing a response.

For an accessible document with a failed condition, this contract returns 412. Quý can reload, compare, and merge. Automatically resubmitting his old content with the new tag would defeat the check. RFC 9110 also permits success when the server determines the requested change already took effect. If a caller omits a required precondition, the API can return 428 under [RFC 6585 §3](https://www.rfc-editor.org/rfc/rfc6585.html#section-3).

#### Two deliveries of the same operation

A client creates one key per intended operation and keeps it across retries. Suppose this API accepts an `Idempotency-Key` header. The server looks up that key within the tenant, caller, and operation type. It compares a stored fingerprint of the target, normalized content, and other parameters that affect meaning. Including the fingerprint in the unique key would allow a changed payload to create a second record instead of exposing conflicting reuse.

A uniqueness constraint in the transactional store lets only one concurrent insert win. Where possible, save the result or its ID in the same transaction as the change. Specify whether duplicates arriving during execution wait for a bounded time or receive a status reference. Reject mismatched payloads and recheck current permissions before returning any saved result.

Keep keys for at least the promised replay window. Enforce the one-seat rule separately because a student can send two keys. An external email provider introduces another boundary where duplicates can arise.

| Stop the process here | Expected state after recovery |
|---|---|
| Before the shared transaction commits | Neither a committed enrollment nor a false success record exists. The caller can retry |
| After commit, before the HTTP response | Exactly one enrollment exists. The key retrieves evidence of the result |
| After the key expires | The original response may be unavailable. The business constraint still prevents two active seats |

If you persist “in progress” separately, a crash can leave that state behind. Short operations can often avoid the extra durable state by using one short transaction. For longer work, specify who can take over and how to check prior effects before repeating it.

The rule changes for purchases. One customer can intentionally place two identical orders. Deduplicating by content alone could discard a valid sale.

#### Errors the caller can act on

Distinguish missing or invalid credentials (401), insufficient permission (403), an absent or deliberately hidden resource (404), a state conflict (409), a caller exceeding a limit (429), and temporary service unavailability (503). A 401 response must include `WWW-Authenticate` with at least one applicable challenge. For [429](https://www.rfc-editor.org/rfc/rfc6585.html#section-4), the server can send `Retry-After`.

Give clients a stable code, a recovery action, timing guidance when useful, and a reference for support. This `application/problem+json` example follows [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457.html) and adds `code`. Keep SQL and stack traces in access-controlled internal records.

```json
{
  "type": "https://example.org/problems/class-full",
  "title": "Class is full",
  "status": 409,
  "code": "CLASS_FULL",
  "instance": "/problems/9e3a"
}
```
