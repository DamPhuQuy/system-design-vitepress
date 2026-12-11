
<a id="sec-14-6"></a>

### 14.6. Revoke access across regions and devices

At 12:00 a teacher reports a stolen phone. The identity service records a logout. At 12:01 the phone can still export grades through region B. The browser cookie on the teacher’s laptop has disappeared. The stolen credential still works.

Start the incident clock at the **durable revocation commit**. Measure the delay from report to commit separately. Define which new actions must stop, which sessions should survive, and what to do with work already admitted. A practical example might allow up to 30 seconds for ordinary account reads, require current authority for every new grade export, and leave public course pages available during an identity outage. These are policy choices. If the authority cannot commit, report the revocation as pending and use an independent containment path if necessary.

#### Choose what to invalidate

| Intent | Authority to change | What else to check |
|---|---|---|
| Sign out this device | Invalidate its server session and associated renewal grant | Existing access tokens, open sockets and stored download links |
| Sign out everywhere | Advance a per-account generation and invalidate older sessions and renewal grants | Every issuer must refuse renewal under the old generation |
| Suspend an account | Persist disabled status as well as invalidating previous credentials | Block new sign-in and recovery paths until authorized reinstatement |
| Remove one class permission | Update that membership and its policy version | An otherwise valid login must lose access to that class only |
| Reject one exposed token | Record its trusted issuer and unique token ID in a denylist checked on the serving path | Retain through the last possible acceptance, including allowed clock skew |

For a small backend, store opaque sessions in the existing database. Check the session, account and resource permission together. If measurements justify local verification, a signed access token can carry an account generation assigned at issuance. A generation is an integer that increases on each invalidation. The verifier compares it with a trustworthy current value. Reading only the number in the token cannot reveal that the authority advanced it. This scheme is an application design. It needs explicit issuer and verifier support.

Verify the token profile, signature, allowed algorithm, issuer, audience and time limits before using its claims. Namespace state by issuer, tenant and subject as appropriate. A generation match does not establish permission to a particular object. Keep signing-key compromise procedures separate. Retiring a signing key can affect many users and cached verification keys can delay enforcement. See [JWT best practices, RFC 8725](https://www.rfc-editor.org/rfc/rfc8725.html).

**Three protocol boundaries matter.**

- An OAuth revocation endpoint can return HTTP 200 for an invalid token. The response cannot certify that every resource server has stopped accepting a previously issued token. Check what happens to related grants under the issuer’s policy. See [RFC 7009, §2](https://www.rfc-editor.org/rfc/rfc7009.html#section-2).
- A protected resource can ask an authorization server whether a token is active through authenticated introspection. Check the returned scope and relevant context. If you cache a positive answer, bound its age and honor the token expiry. Treat a failed lookup as unknown. See [RFC 7662, §§2 and 4](https://www.rfc-editor.org/rfc/rfc7662.html).
- With federated login, an identity provider may notify a relying application through [OpenID Connect Back-Channel Logout](https://openid.net/specs/openid-connect-backchannel-1_0.html). Validate the logout token under its own rules and map the issuer and session or subject to local sessions. Handle repeated delivery safely. Test what survives if the notification never arrives.

#### Race the refresh operation against logout

A refresh token lets a client obtain new access tokens. A refresh **family** includes the original credential and its successive replacements. Under rotation, each successful use replaces the current refresh token. Retain the relationship so that reuse of an old token can trigger containment. For public clients, [OAuth security practice, RFC 9700 §4.14](https://www.rfc-editor.org/rfc/rfc9700.html#section-4.14) specifies sender-constrained refresh tokens or rotation to detect replay.

Consider this unsafe sequence. A refresh reads active account generation 7. Logout commits generation 8. The refresh then creates a fresh grant using generation 8 because it rereads the latest number while signing. A stolen credential has crossed the logout boundary.

One database design prevents this history.

1. Bind each refresh family to the account generation at login. Store a protected verifier for the refresh secret. Never record the raw secret in telemetry.
2. Serialize refresh and account logout on the same account row. Acquire any family lock next in a consistent order. Inside the transaction check active status, generation, expiry, client binding and the presented token’s position in the family. Consume the current token and create its successor atomically. Issue only for the generation the transaction authorized.
3. Logout advances the generation in that same ordering and records a durable invalidation event. Every renewal path rejects an older family. A refresh that won the race can still return its response after logout. The response carries the old generation, subject to the serving path’s freshness limit.
4. On detected reuse, follow the grant’s replay policy, invalidate the affected active renewal authority and require fresh authentication where appropriate. Commit that containment even when returning an error. A framework that rolls back on an exception can accidentally undo the revocation.

Two browser tabs can race a legitimate rotation. A lost response can leave a client holding only the consumed credential. Coordinate concurrent refreshes in the client and test recovery after ambiguous delivery. A server observing reuse may be unable to distinguish those cases from theft. Document the availability cost of signing the user in again.

A sensitive database write needs its own ordering rule. If the promise says no grade change may commit after a preceding logout, serialize the final permission check and mutation against logout in the same authority. An earlier gateway check leaves a race. A queued export needs a fresh check before releasing the result. An exported file or bytes already delivered cannot be recalled by changing a session row.

#### Calculate the longest stale acceptance

Suppose all new requests on one path must pass **both** token validation and a generation check. Let $R$ be remaining token life at revocation, $S$ the total extra expiry allowance including clock error, $L$ the maximum age of the upstream state when sampled, $C$ the maximum additional reuse time and $E$ any remaining timing uncertainty for that state check. Under fixed expiry, no renewal with old authority, and enforcement at the actual decision point,

$$
D_{\text{path}} \le \min(R+S,\ L+C+E).
$$

Either failed check stops the request. Along a chain where one decision mints an independent grant, delays can **add**, as in [14.1](#sec-14-1). Across parallel ways to get the data, the slowest path determines the system bound. An open stream that never checks again may have no finite bound. Recheck periodically or terminate it within a stated interval.

For example, $R=600$, $S=5$, $L=4$, $C=20$ and $E=1$ seconds give a 25-second bound for this path. If the four seconds of replica lag are only a measured p99, the hard bound from that argument disappears. The fixed token expiry still limits this token to 605 seconds under the other assumptions. A replica that loses contact must prove freshness or stop issuing fresh positive decisions. Restarting a TTL every time someone reads a stale copy defeats the calculation.

Use a monotonic elapsed timer locally. Anchor cache age to the authoritative observation, conservatively including time in transit. Propagate remaining validity across layers. Never copy a monotonic timestamp between hosts as though they shared its origin.

#### Handle scale and partitions

A useful starting estimate is $Q_{\text{online}}=Q(1-h)$ for one authority call per cache miss, request rate $Q$ and observed hit fraction $h$. At 80,000 decisions/s and 98% hits, expect 1,600 calls/s. A cold fleet can send 80,000/s. At a constant mean 25 ms per call, steady mean concurrency would rise from 40 to 2,000. Under overload, latency itself can grow. Count retries, refreshes and background reconciliation separately. Measure the hit fraction at the actual freshness limit.

Coalesce simultaneous lookups for the same security context, cap outstanding checks, and spread early refreshes without extending expiry. Preserve capacity for logout and containment. A denylist has a different cost. At 200 newly revoked distinct tokens/s and 900 seconds of mean remaining retention, expect about 180,000 live entries in steady state. Measure memory including keys, indexes and replicas. Evicting an unexpired denial can restore access if absence means permission.

Push invalidations to shorten the common delay. Keep a durable change record with the authoritative update, replay missed changes and reconcile after reconnect. Apply increasing per-account versions idempotently. Prevent an older in-flight cache fill from replacing a newer invalidation, for example by retaining the highest known version and checking it atomically at insertion. A version gap in a stream of incremental changes may require a fresh snapshot. A completely missing final message creates no visible gap until you compare with the authority.

When a region loses contact, a local verifier sees the same evidence whether another region just revoked the account or nothing changed. To guarantee current authorization, withhold the protected action until the authority can answer. For explicitly bounded reads, allow only the remaining approved freshness window. Distinguish known denial from temporary inability to verify in internal metrics and retry policy. A dependency timeout should not erase a valid session or trigger a fleet-wide refresh loop. After restoring old data, rebuild current invalidations or invalidate affected credentials before reopening access.

#### Drill. Isolate one verifier while keeping its API reachable

Use two local verifier processes, a disposable authority and synthetic credentials. If your app has one instance, run a second copy with an independent cache. Give B a test adapter that can block authority calls and suppress invalidations independently. Keep client traffic flowing. Record the build, settings and clock uncertainty. Never include real credentials in the trace.

1. Give A and B the same active test account at generation 7 and a second unaffected account. Obtain two device sessions. Warm both caches. Confirm a protected read and an export work. Choose a 20-second hard reuse limit for reads and a current check for every export. Use tokens with more than two minutes left.
2. Suppress B’s invalidations, block its authority calls and commit global logout through A. Record the commit acknowledgement and authoritative generation 8. If using acknowledgement time as a proxy, also record the request start to bracket the true commit.
3. Probe both regions once per second for at least 45 seconds with the old access token, both renewal credentials and the control account. Include a warmed read, a new export, an already queued export and an open connection. Check actual bytes and committed side effects. A successful HTTP status on a polling endpoint might mean only that a job exists.
4. Reconnect B. Deliver version 8 twice, then a delayed version 7 response. Restart B with an empty cache and repeat. In a separate run pause refresh just after validation, start logout, release refresh and test every credential returned. Repeat with the order reversed.
5. Change one fault without telling the investigator. Drop only the last invalidation, let a stale replica answer repeatedly, or let a positive cache entry slide on every hit. Ask the investigator to locate the first broken assumption from evidence before reading the expected outcomes.

Record route, region, elapsed interval, policy version, decision source, age, outcome and a synthetic correlation ID. Keep per-user identifiers out of metric labels. Report the last observed stale success, first sustained refusal, probe spacing, unknown results and false refusals for the control account. A single passing probe cannot prove a bound between samples.

**Review after the run.** B must withhold new sensitive exports while it lacks authority, even for the control account. Count that availability loss. In this drill, a read cached directly from current state before isolation must stop by its original 20-second deadline, allowing only declared measurement uncertainty. Neither old family may renew under generation 8. Reordered messages, late responses and restarts must never reopen an invalidated path. If only B fails after reconnect, compare its version and freshness source with A’s before changing token lifetimes. If only the queued export leaks, inspect the final delivery check. Submit one failing history, a repair, a rerun under the same fault and one new fault that the repair does not cover.

[Apply this to the regional incident](#sec-23-11) · [Contents](#contents)
