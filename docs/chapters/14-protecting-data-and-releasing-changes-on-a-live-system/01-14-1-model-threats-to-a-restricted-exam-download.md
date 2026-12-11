
<a id="sec-14-1"></a>

### 14.1. Model threats to a restricted exam download

For a timed, multi-region revocation contract, continue to [14.6](#sec-14-6).

Trace the path from the browser through the CDN, proxy, application, database, and file store. Mark each boundary where trust changes. Include background jobs, admin screens, logs, test environments, and backups. For each asset, record who may do what, the evidence behind the decision, retention, and how a violation would become visible.

An outsider reading the answer key violates **confidentiality**. An unauthorized change to the PDF, owner, or seat count violates **integrity**. A student with permission who cannot submit on time experiences an **availability** failure. Refusing downloads when permission checks fail protects confidentiality at a cost to availability. Decide which losses are tolerable for each action.

A small team can build a threat model in four steps.

1. Map where data flows, where it persists, and where the acting identity changes.
2. Describe a concrete violation from a plausible starting position. For example, a legitimate student knows a document ID from another class.
3. Choose where to check access before releasing data, what evidence to retain, and how to limit harm if the check fails.
4. Write both denial and success tests to catch excess access and false denials.

Prioritize credible paths with serious consequences. Multiplying likelihood by impact gives little useful precision when both are uncalibrated ranks from 1 to 5.

| Invariant | Failure to consider | Verification |
|---|---|---|
| Only members receive links to restricted exams, subject to the stated revocation delay | Swapped IDs, recent revocation, excessive worker privileges | Use accounts from two classes. Swap IDs across the API, preview, export, and a warm cache |
| People can edit only documents they manage | A client adds `owner_id` or `role` to an update | Allow only writable fields and inspect the resulting state |
| Unapproved uploads stay private | Predictable URLs or public thumbnails before approval | Try every read path while approval is pending |
| Secrets stay out of telemetry | Proxy logs capture a signed query string or traces copy headers | Insert a recognizable synthetic marker and search the whole pipeline, including error records |

**Authentication** binds a request to an identity. **Authorization** evaluates a particular action on a particular object in the current context. The role `STUDENT` says nothing about class membership. If membership is the only way to access a document, a read policy might be

$$
allow(u,d)=authenticated(u)\land active(u)\land member(u,class(d))\land published(d).
$$

Deny by default when an attribute is missing. Take the identity from a verified session, check the resource on the server, and include scope in the query. For sensitive writes, handle races between checking and updating with a conditional update or a suitably synchronized transaction. Even an unguessable UUID needs an authorization check. See the [OWASP Authorization Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html).

Role-based access control (RBAC) maps a role such as editor to permitted operations. Attribute-based access control (ABAC) considers the subject, object, action, and environment. It can check whether the exam release time has passed. Relationship-based access control can check a path from student to class to document. One query in the existing database can combine these rules. Consider a separate policy service when many callers need the same semantics and you can handle its latency, failures, and revocation delays. [NIST SP 800-162](https://csrc.nist.gov/pubs/sp/800/162/upd2/final) covers ABAC. [Saltzer and Schroeder](https://www.mit.edu/~Saltzer/publications/protection/) explain complete mediation and least privilege.

In the query below, each organization has its own data scope and is called a *tenant*. Assume that user, class, and document IDs can repeat across tenants. The driver binds parameters prefixed with a colon. Both `:actor` and the tenant scope come from verified context.

```sql
SELECT d.object_version
FROM documents AS d
WHERE d.tenant_id = :tenant
  AND d.id = :document
  AND d.status = 'PUBLISHED'
  AND EXISTS (
    SELECT 1
    FROM memberships AS m
    JOIN accounts AS a
      ON a.tenant_id = m.tenant_id AND a.id = m.user_id
    WHERE m.tenant_id = d.tenant_id
      AND m.class_id = d.class_id
      AND m.user_id = :actor
      AND m.active AND a.active
  )
```

Omitting the tenant join can leak data across two classes with the same ID. Test that exact collision. The query evaluates one snapshot at read time. Suppose an instructor removes B from the class and then publishes the answers. Combining an old permission cache with new content could give B material that B was never entitled to see at any valid point in time.

With one database, read content metadata and permissions from the same sufficiently recent authoritative state. Bind the download grant to the exact object version. Across independent stores, one option is to attach a minimum permission version to the content and require a decision at least that recent. This needs trustworthy version ordering and a way to honor subsequent revocations. [Pang et al., Zanzibar, USENIX ATC 2019](https://www.usenix.org/conference/atc19/presentation/pang) explain why causal order matters across permission and content changes.

**How long can revoked access persist?** Suppose a membership decision stays cached for up to 60 seconds after an authoritative read. A signed URL lasts 300 seconds. Just before the cache entry expires, the old decision can authorize a fresh URL. Under these assumptions, a user could start a download almost 360 seconds after revocation, plus any clock error. A transfer already in progress may continue. Expiry cannot erase a downloaded copy. A sliding cache lifetime or a stale replica can invalidate this bound. To stop new access within 30 seconds, shorten the entire chain or verify sufficiently fresh permissions at the serving point on every request.

Anyone holding an [Amazon S3 presigned URL](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html) can use it within the signer's permissions, expiry, and resource policy. If A forwards a valid link to B, B might download without application access. A policy that checks only link issuance must account for forwarding. If identity matters on every download, enforce session permissions at the serving point, including cache hits and byte-range requests. Block public paths around this check at the origin.

Set separate lifetimes for cached **content** and the decision about **who may read it**. Under [RFC 9111](https://www.rfc-editor.org/rfc/rfc9111), `private` restricts shared caching and `no-store` tells compliant caches to avoid storing the response. Neither can prevent a recipient from making a copy.
