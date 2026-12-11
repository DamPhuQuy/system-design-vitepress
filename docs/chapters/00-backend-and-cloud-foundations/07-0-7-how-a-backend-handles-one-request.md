
<a id="sec-0-7"></a>

### 0.7. How a backend handles one request

[Part 0](#sd-0) · [Contents](#contents)

An opens paper 42 in two tabs. Both show version 7. She corrects the title in the first tab. A minute later the second tab submits an older edit. Meanwhile Bình, who can read the paper, tries to rename it. The backend has to answer two independent questions. May this caller edit the paper? Is the caller editing the version that is still current?

A **backend** is the code running on machines the service operator controls. The browser can hide the Edit button and warn about stale data. Anyone can still send a request directly. The server must enforce both rules even if the request comes from a script, an old mobile client, or two tabs racing each other.

#### Write the contract before choosing classes

An API contract tells a caller what to send, what each outcome means, and which effects may have happened. Suppose a successful read returns an integer version alongside the title. Every change to the editable record advances that version. An's first tab sends this abbreviated HTTPS request. Authentication and browser security headers are omitted here.

```http
PATCH /papers/42/title HTTP/1.1
Host: study.example
Content-Type: application/json
Accept: application/json, application/problem+json

{"title":"Discrete Fourier transform","expectedVersion":7}
```

The path selects a paper. The body names the requested change and its precondition. This endpoint accepts a small application-specific JSON document. The server gets the caller's identity from verified credentials. Letting the client supply an owner ID as proof of ownership would let Bình impersonate An.

| Outcome | Meaning in this contract | Client action |
|---|---|---|
| 200 with `{"id":42,"version":8}` | The title change and its audit entry committed | Keep the returned version for the next edit |
| 400 | Malformed body or invalid field | Correct the input |
| 401 | This API needs valid authentication | Authenticate through the configured scheme |
| 403 | A policy such as a route restriction or CSRF check denied the request | Resolve the policy failure |
| 409 | No editable row matched the submitted version and caller | Fetch the current view if allowed. Reconcile before resubmitting |
| 415 | Unsupported body format | Check the media type |
| 5xx, lost response, or timeout | The client may lack a definitive outcome | Check the resource or operation result before retrying |

Here a missing paper, the wrong owner, and an old version deliberately produce the same 409. This avoids a second lookup and revealing which condition failed, at the cost of a less specific explanation. A public catalog might distinguish 404, 403, and 409. Another standard design returns an ETag on reads and uses `If-Match` on writes. A failed HTTP precondition normally returns 412. Document the chosen convention and keep it consistent. See [HTTP semantics](https://www.rfc-editor.org/rfc/rfc9110.html) and [PATCH](https://www.rfc-editor.org/rfc/rfc5789.html).

A timeout after commit is possible. Retrying with version 7 then gets a conflict. This protects newer edits but cannot tell the user whether the earlier attempt committed or somebody else changed the row. A client that needs a definitive answer about a particular attempt needs a durable operation identifier and a way to look up its result. Chapter 5 develops that contract.

#### Follow the request through a Spring Boot application

An ordinary Spring MVC application can handle this entire operation in one process.

1. A reverse proxy may terminate TLS, limit body size, and forward the request. The embedded HTTP server parses it and dispatches work. In a blocking application a request usually occupies a thread while it waits for the database.
2. Servlet filters run around the request. [Spring Security's filter chain](https://docs.spring.io/spring-security/reference/servlet/architecture.html) can establish an authenticated principal, check route access, and reject a forged browser request before the controller runs. A *principal* represents the caller under the application's identity rules.
3. Spring MVC matches the HTTP method and path to a controller. It converts the path variable to a number, decodes JSON into a request object, and checks declared constraints. Bad input can fail here before the handler body starts.
4. The controller passes ordinary values to the application service, a function or class implementing the use case. The service coordinates policy and persistence. Here the decisive ownership and version checks run inside the write itself.
5. The database client borrows a connection from a pool. A transaction groups the change and its audit record. On success both commit. On failure both must roll back. The connection returns to the pool.
6. MVC serializes the result into JSON and sends it back. An exception handler can translate known failures into a stable response. Serialization and network delivery can fail even after a successful commit.

These steps explain why a client can see a slow request when the SQL itself is fast. The request might wait for a thread, a connection, a row lock, or a slow reader. Record durations at those boundaries before changing pool sizes.

#### Organize the code around what changes together

A **layer** groups responsibilities. A **module** groups related behavior behind a boundary. TủĐề can have papers, enrollment, and accounts modules in a single deployable application. Inside papers, the web layer understands HTTP, application code runs use cases, domain rules describe valid changes, and persistence code knows SQL. These can be neighboring methods or classes. A module boundary can be a package with a small public API.

| If this changes | Where to start |
|---|---|
| Rename a JSON field without renaming a database column | Request or response mapping in the controller |
| Allow designated editors as well as owners | Paper policy and the query enforcing it |
| Require a reason whenever a published title changes | The use case or a paper domain method shared by every entry point |
| Replace a slow query with an equivalent one | Persistence code and its database tests |
| Send a notification after a committed change | The transaction that records the intent and the worker that delivers it |

In Servlet terms, a controller resembles a servlet, the service plays the role often called BO, and a repository resembles a DAO. MVC views can render HTML or an API can serialize response data. A data transfer object (DTO) defines the fields crossing a boundary. Accepting a database entity directly as an update body risks letting a caller set fields such as owner, moderation status, or publication time. An explicit request type limits what the operation can change.

#### A small vertical slice in Java

Start with a Spring Boot application using Java 17 or later on a compatible Boot line, Spring MVC, Jakarta Validation, Spring Security, JDBC, and the PostgreSQL driver. Configure a data source and transaction manager. Put these types in a package scanned by the application. This is one feature inside an authenticated app. It assumes that the security configuration requires authentication on this route and maps a verified account to the custom `Actor` principal below. A stock login principal has a different type and needs a mapping. Section 0.8 explains the trust boundary.

Create this isolated teaching schema in a test database. In a project, apply schema changes through versioned migrations. Paper 42 belongs to account 11.

```sql
CREATE TABLE papers (
    id BIGINT PRIMARY KEY,
    owner_id BIGINT NOT NULL,
    title VARCHAR(160) NOT NULL,
    version BIGINT NOT NULL CHECK (version >= 0)
);

CREATE TABLE paper_edits (
    paper_id BIGINT NOT NULL REFERENCES papers(id),
    version BIGINT NOT NULL,
    actor_id BIGINT NOT NULL,
    edited_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (paper_id, version)
);

INSERT INTO papers VALUES (42, 11, 'Fourier', 7);
```

The Java types can share one source file for the exercise. In a larger module, split them when callers or tests benefit. The service uses Spring's JDBC helper directly because it needs only two statements.

```java
import java.net.URI;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.http.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

record Actor(long id) {}
record Rename(@NotBlank @Size(max = 160) String title,
              @NotNull @PositiveOrZero Long expectedVersion) {}
record Edited(long id, long version) {}
class EditConflict extends RuntimeException {}

@RestController
class PaperController {
    private final PaperEdits edits;

    PaperController(PaperEdits edits) {
        this.edits = edits;
    }

    @PatchMapping(path = "/papers/{id}/title", consumes = "application/json")
    Edited rename(@PathVariable("id") long id,
                  @AuthenticationPrincipal(errorOnInvalidType = true) Actor actor,
                  @Valid @RequestBody Rename body) {
        return edits.rename(id, actor.id(), body.title().strip(),
                            body.expectedVersion());
    }

    @ExceptionHandler(EditConflict.class)
    ProblemDetail conflict() {
        var p = ProblemDetail.forStatusAndDetail(
            HttpStatus.CONFLICT, "Reload the paper if you still have access.");
        p.setType(URI.create("https://study.example/problems/edit-conflict"));
        p.setTitle("The edit could not be applied");
        return p;
    }
}

@Service
class PaperEdits {
    private final JdbcTemplate db;

    PaperEdits(JdbcTemplate db) {
        this.db = db;
    }

    @Transactional
    public Edited rename(long id, long actorId, String title, long expected) {
        int changed = db.update("""
            UPDATE papers SET title = ?, version = version + 1
            WHERE id = ? AND owner_id = ? AND version = ?
            """, title, id, actorId, expected);
        if (changed != 1) throw new EditConflict();

        long next = Math.addExact(expected, 1);
        db.update("""
            INSERT INTO paper_edits(paper_id, version, actor_id)
            VALUES (?, ?, ?)
            """, id, next, actorId);
        return new Edited(id, next);
    }
}
```

Read the two constructors first. The controller needs a `PaperEdits` object. That object needs a `JdbcTemplate`. Spring builds and supplies them from its container of managed objects, called beans. This is **constructor dependency injection**. In a test you can construct the same objects explicitly. An interface helps if implementations genuinely vary. The constructors already make the dependencies visible. Spring normally shares these beans across requests, so keep the current caller and request data in method arguments or local variables. See [Spring dependency injection](https://docs.spring.io/spring-framework/reference/core/beans/dependencies/factory-collaborators.html) and [Boot SQL configuration](https://docs.spring.io/spring-boot/reference/data/sql.html).

The fields illustrate different checks.

- `Long` permits a missing version to become null, which `@NotNull` rejects. A primitive default of zero could accidentally select a real version. The title must be nonblank and no longer than 160 Java string units before trimming. Define Unicode length rules explicitly if the product promises a limit in visible characters.
- The controller checks input shape. The database checks facts that may change concurrently. Binding the values to `?` keeps them separate from SQL syntax, even for a title containing quotes. Dynamic column names require a separate allowlist.
- The primary key allows at most one matching row. At PostgreSQL Read Committed, a competing update that waits for a committed change rechecks the predicate. Once version 8 commits, the second tab's version 7 cannot match. Bình's account fails the owner condition at every version. The same protection must cover every edit path.
- An audit entry records who changed which version without copying the paper content. The unique key makes a duplicate entry fail. If the insert fails, the entire transaction should roll back. Check this by deliberately creating a conflicting audit key in a disposable fixture.

Spring normally implements `@Transactional` through a proxy that surrounds calls from another bean. In this example it begins the transaction, invokes the method, then commits before returning control to the controller. A direct call on a manually constructed object bypasses that proxy. Calling another method on the same object usually bypasses it too. By default, unchecked exceptions and errors trigger rollback. Check rollback rules for checked exceptions, and avoid catching a failure inside the transaction and returning success. See [transaction behavior](https://docs.spring.io/spring-framework/reference/data-access/transaction/declarative/annotations.html).

The example maps one known conflict with [Spring Problem Details](https://docs.spring.io/spring-framework/reference/web/webmvc/mvc-ann-rest-exceptions.html). Use a stable problem type that clients can recognize. Publish documentation at a real URI in your application. Keep human wording free to change. Configure and test consistent handling of [validation failures](https://docs.spring.io/spring-framework/reference/web/webmvc/mvc-controller/ann-validation.html), malformed JSON, security filter rejections, and unexpected errors separately. Controller advice alone may miss failures in earlier filters. A database outage must stay distinguishable from an edit conflict. Return safe details and an opaque support ID where useful. Keep stack traces, SQL, and secrets out of client responses. [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457.html) defines the problem format.

#### Decide when the caller can stop waiting

The rename is synchronous. The caller waits until the database decides whether the edit committed. Suppose TủĐề must also rebuild a search index and email subscribers. Calling remote services inside the transaction holds a connection and possibly locks throughout network delays. If email succeeds and the database rolls back, recipients hear about an edit that never happened. A local rollback cannot retract that email.

If delivery matters, write a pending event in the same transaction as the edit. After commit, a worker reads pending events, attempts delivery, records progress, and retries transient failures. Use a stable event ID to handle a crash after delivery but before progress is saved. This is the transactional outbox in Chapter 11. A thread pool or `@Async` alone can lose in-memory work on restart. A single process can run both HTTP handlers and a periodic worker against the same database.

The rename can still return 200 when its contract promises only the committed edit. If the requested operation itself remains pending, such as processing a large upload, return 202 with a durable job ID and a status URL. Define completion, failure, retry, expiry, and who may inspect the job. Measure time to a usable result separately from time to acceptance.

#### Check your understanding

1. Two valid edits reach different application instances. Both read version 7 before writing. Would a Java lock in each instance prevent the lost update?
2. The audit insert fails. A unit test built with `new PaperEdits(db)` leaves the changed title in place. Does this prove production rollback is broken?
3. A successful rename takes 60 ms in SQL and 800 ms as measured by the client. How would you account for the difference?

**Answers.** The locks protect separate heaps. The conditional database update coordinates both writers at the shared row. For rollback, call the managed bean through its proxy against a real test database and inspect both tables from another transaction after failure. For latency, time the same request through the proxy, dispatch, pool wait, queries, commit, serialization, and transfer. Check which waits the SQL timer already includes. Avoid adding overlapping spans or subtracting percentiles from different requests.
