
<a id="sec-0-8"></a>

### 0.8. Identity, sessions and access control

After the single-service checks, follow [a logout across two regions](#sec-14-6).

[Part 0](#sd-0) · [Contents](#contents)

The rename code trusts `actor.id()`. That line is safe only if the application can explain where the identity came from and why it may act on this paper. Treat a browser, mobile app, or upstream service as a caller whose assertions need a defined basis for trust.

#### Separate the questions a server must answer

| Question | Mechanism | Example |
|---|---|---|
| Who made this request? | Authentication | Verify a login session and recover account 11 |
| Can this account perform this action on this resource now? | Authorization | Verify ownership of paper 42 during the update |
| What evidence should remain? | Auditing | Record account, paper, version, outcome, and time |

A credential proves something under a protocol. A password proves knowledge of a secret. A bearer token lets its holder exercise the authority it conveys. A stolen bearer token can work even when the thief never knew the password. Protect credentials in transit with HTTPS, limit what they authorize, and plan for expiry and revocation.

A **role** groups permissions. A reporter might create drafts and an editor might publish them. Ownership, class membership, tenant, resource state, and time can narrow those permissions. Write policy as a predicate. For a school platform, editing might require an active account, the same school, an editable paper, and either ownership or an explicit editor grant.

Deny by default. Check every entry point, including list filters, exports, file downloads, cached copies, and background jobs. Scope queries to permitted rows and restrict fields returned. An unpredictable ID reduces guessing but grants no permission. A verified token with a broad write scope still needs an object check. If revocation must take effect immediately, define the precise decision point and coordinate the policy check with the write. The example in section 0.7 enforces ownership only. See the [OWASP authorization guide](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html).

#### Password login and recovery

At registration, pass the password to a maintained password-hashing library. Store its encoded verifier, which typically includes the algorithm, cost parameters, a fresh random salt, and the derived value. The salt can be public. It makes equal passwords produce different stored values and defeats reuse of a single precomputed table across accounts. A slow, memory-hard function raises the cost of each offline guess if the database leaks.

For new systems, consider Argon2id following [OWASP password storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html). Select parameters against a supported profile and measure latency, memory, and concurrent login capacity on your hardware. A fast general-purpose digest such as plain SHA-256 makes offline guessing cheap. For an existing bcrypt installation, account for the implementation's input length limit and plan upgrades. Avoid silently truncating passwords.

At login, look up the account and call the library's verification routine with the entered password and stored verifier. It reuses the encoded salt and parameters. Generating a new salted hash and comparing the two strings would reject a correct password. After successful verification, rehash with stronger parameters when needed. Rate-limit attempts across relevant account and network dimensions, avoid revealing which accounts exist, and monitor abuse. Offer stronger authentication, such as passkeys, especially for privileged actions. See [NIST SP 800-63B](https://pages.nist.gov/800-63-4/sp800-63b.html) for authenticator and recovery requirements in its scope.

Recovery is another route into the account. Send a short-lived, unpredictable, single-use reset credential over a verified channel. Protect the stored verifier, consume it atomically, and avoid logging the link. Notify the owner of consequential changes. Decide whether resets invalidate existing sessions and refresh tokens, then test the decision. Recheck identity for sensitive operations such as changing the recovery address.

#### A browser session from login to logout

For a first-party web application, an opaque session ID is a useful starting point.

1. After successful login, the server creates or rotates a cryptographically random session ID. Rotation prevents an earlier anonymous ID from becoming a reusable authenticated credential.
2. The session store maps the ID to a principal, issuance time, idle and absolute expiry, and any state needed for revocation. The browser receives a cookie over HTTPS.
3. On matching requests, the browser sends the cookie automatically. The server checks that the session exists, remains valid, and meets policy. It supplies the verified principal to the handler.
4. Logout invalidates the server session and expires the matching browser cookie. Expire or revoke other sessions as policy requires. Replaying the old ID should fail.

An illustrative response header is

```http
Set-Cookie: __Host-session=opaque_random_value; Path=/; Secure; HttpOnly; SameSite=Lax
```

`Secure` restricts transmission to secure connections. `HttpOnly` keeps ordinary page JavaScript from reading the cookie. Malicious script running in the page can still send authenticated requests. `SameSite` limits when a browser attaches the cookie across sites. The `__Host-` prefix requires a secure host-only cookie with path `/` and no Domain attribute in supporting browsers. Browser expiry and server validity are separate. See [MDN on Set-Cookie](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie) and [OWASP session management](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html).

A single instance can keep sessions in memory if losing logins on restart is acceptable. With two instances, a request may reach a different one. A shared database or session store gives both a common revocation point. Sticky routing keeps requests together while the instance lives but complicates failover. Decide what happens when the store is unavailable. A missing authorization decision must never silently grant access.

#### Token format, transport, and revocation

A cookie is a browser storage and transport mechanism. A session is a relationship maintained across requests. A JSON Web Token (JWT) is a format for claims. You can carry a JWT in a cookie or send an opaque access token in an Authorization header. Select each independently.

A common signed JWT consists of encoded header, payload, and signature segments. Anyone holding it can usually read the payload. A valid signature protects integrity under the chosen key. It says little about whether the caller still belongs to a class. Keep claims small and exclude secrets.

Use a maintained verifier configured for the exact token purpose. Pin trusted issuers and allowed algorithms. Obtain verification keys from trusted configuration or issuer metadata, handle key rotation, and reject unverifiable tokens. Check the intended audience, required claims, expiration, applicable not-before time, and token type under the selected profile. Allow only bounded clock skew. Decoding a payload or trusting an arbitrary key location from its header would let untrusted input drive the decision. See [JWT Best Current Practices](https://www.rfc-editor.org/rfc/rfc8725.html).

Local verification can save a shared lookup, but a self-contained token can outlive a role change. If a token lasts 15 minutes and access is revoked two minutes after issuance, local expiry alone can leave roughly 13 minutes of access, plus any accepted skew. Short lifetimes narrow that window. Online policy checks, token introspection, or a revocation store can narrow it further at a latency and availability cost. Revoking a refresh token usually prevents future renewal while already issued access tokens follow their own validation rules. Clearing the browser copy leaves stolen copies untouched.

#### Delegated access and external sign-in

OAuth 2.0 lets a client obtain limited access to a resource server. For example, a student can authorize TủĐề to read selected files from a storage provider without sharing the provider password. The provider's authorization server issues an access token for the resource API. A scope limits delegated authority. The resource API still checks applicable permissions. OAuth access tokens can be opaque.

OpenID Connect (OIDC) adds an identity layer for sign-in. An ID token tells the client about authentication at the issuer. An access token goes to the API for which it was issued. Keep separate validation rules so an API cannot accidentally accept an ID token minted for the frontend.

For a server-backed web app, trace an authorization code flow with PKCE through one login. A Backend for Frontend (BFF) can keep OAuth access and refresh tokens on the server and expose only a session cookie to the browser. For a browser-only public client, treat any token available to same-origin JavaScript as exposed to successful cross-site scripting. Persistent browser storage increases token theft persistence. In-memory storage limits persistence after a reload but does not stop malicious code from using the token while it is live. The recent [OAuth 2.0 for Browser-Based Applications BCP, RFC 10017](https://www.rfc-editor.org/rfc/rfc10017.html) describes these architecture trade-offs. A BFF cookie still needs CSRF protection, and HttpOnly does not prevent injected code from issuing authenticated requests.

1. TủĐề creates fresh transaction state, a nonce, and a random PKCE verifier. It binds them to the initiating browser session. It redirects to a configured provider with the registered callback URI, `openid` scope, requested permissions, state, nonce, and an S256 challenge derived from the verifier.
2. The provider authenticates the student, obtains any required consent, and returns a short-lived code to the callback. TủĐề checks the response belongs to the expected transaction and issuer. It rejects mismatched state and consumes transaction state once.
3. The backend exchanges the code and original verifier at the trusted token endpoint. A confidential client also authenticates as configured. PKCE binds redemption to possession of the verifier. Keep client secrets off public browser and mobile clients.
4. The OIDC library verifies the ID token under the provider's rules, including signature, exact issuer, intended client audience, expiry, nonce, and authorized party where applicable. Map the pair `(issuer, subject)` to the local account. Email alone can change or collide across providers.
5. TủĐề establishes its own browser session. If delegated API access is needed, keep provider tokens protected on the backend, request minimal scopes, and renew only as needed. Use refresh token rotation or sender binding as the client profile requires. Handle revocation and suspected reuse.

Use a vetted client library and exact redirect registration. Avoid implicit token delivery and password grants in new designs. Read [OAuth security best current practice](https://www.rfc-editor.org/rfc/rfc9700.html) and [OpenID Connect Core](https://openid.net/specs/openid-connect-core-1_0.html) for the protocol checks. Signing out of TủĐề, ending the provider session, and revoking delegated access are separate operations.

#### Why CORS and CSRF need separate tests

An **origin** consists of scheme, host, and port. Browser **site** rules generally use the scheme and registrable domain. Thus `https://app.example.edu` and `https://api.example.edu` are different origins but ordinarily the same site. Changing a port changes the origin. Cookie attachment and JavaScript response access follow different rules.

**Cross-origin resource sharing (CORS)** tells browsers which origins may read a response and whether certain requests may proceed after a preflight. For a credentialed cross-origin frontend, use an explicit trusted origin, allow credentials when required, restrict methods and headers, and configure the client to send credentials. Vary cached origin-dependent responses by Origin. A wildcard origin cannot authorize credentialed browser reads. Cookie policy can still prevent attachment. Handle permitted preflights without requiring a user session on the preflight itself, then authenticate the actual request. Command-line clients can ignore browser CORS restrictions. See [MDN's CORS guide](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS).

**Cross-site request forgery (CSRF)** exploits credentials a browser attaches automatically. Imagine an unrelated page submits a form that changes the student's recovery address. If the browser attaches a valid session cookie and the server accepts the request, the change can succeed even when the page cannot read the reply. Some cross-origin requests reach the server without preflight.

Keep safe methods such as GET free of requested state changes. For cookie-authenticated writes, enable the framework's CSRF protection and send its token as required, often in a hidden form field or custom header. Validate trusted origins where appropriate and choose SameSite deliberately. SameSite is scoped to a site, not an origin, so a compromised sibling subdomain can still initiate a same-site request. A top-level cross-site GET can also carry a Lax cookie. Test both cases, and do not rely on SameSite alone where untrusted sibling hosts or state-changing GET routes exist. See the OWASP CSRF Prevention Cheat Sheet at https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html. A JWT in an automatically sent cookie has the same exposure. If credentials travel only in an explicitly set bearer header, analyze which code can obtain and send it, and check for fallback cookie paths. Malicious script running in a trusted origin can often defeat CSRF defenses. Escape output for its rendering context, sanitize permitted HTML, and limit script execution with a suitable content security policy. See [Spring Security CSRF protection](https://docs.spring.io/spring-security/reference/servlet/exploits/csrf.html).

#### Make access decisions observable without leaking credentials

Record a request ID, action, policy outcome, reason category, time, and the minimum subject and resource identifiers needed for investigation. Restrict access, define retention, and protect audit integrity. Treat user-supplied fields as untrusted. Use structured encoding and bound their lengths. Avoid raw passwords, authorization headers, cookies, access and refresh tokens, reset URLs, and unrestricted request bodies. Apply redaction to proxy logs, traces, exception reports, and exports too. See the [OWASP logging guide](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html).

A denied edit might produce this restricted audit event. Keep individual IDs out of metric labels.

```json
{"request_id":"r91","action":"paper.rename","subject_id":22,
 "paper_id":42,"outcome":"rejected","reason":"no_matching_editable_version"}
```

The reason reflects what the conditional write actually established. Calling it a confirmed ownership violation would corrupt the audit trail whenever an owner used an old version.

#### Practice and answers

1. An authenticated student changes paper 42 to paper 43 in the URL. Both IDs exist, but another student owns 43. Which test catches a missing authorization check?
2. A browser displays a CORS error after a settings change. Can the operator conclude that the write failed?
3. A user logs out, but a copied API token still works. Which state should you inspect?
4. A school removes a student's access to a private PDF. What else must a revocation test cover beyond the API?

**Answers.** First, exercise the real endpoint as a different owner with an otherwise valid version and credentials. Verify the denial and unchanged database state. A login test alone misses the bug. Second, inspect whether the actual request followed a preflight and check committed state. A browser can hide a reply after a successful write. Third, identify the credential presented, its issuer, audience, expiry, session binding, and revocation mechanism. Check whether logout ended only the browser session or also revoked renewal and outstanding access. Finally, retry the old file URL, cached path, origin, and any signed download grant. Define how long each can remain usable. Bytes already downloaded are outside server revocation control.
