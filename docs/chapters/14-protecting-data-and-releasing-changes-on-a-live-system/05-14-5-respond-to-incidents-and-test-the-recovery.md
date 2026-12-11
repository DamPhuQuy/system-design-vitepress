
<a id="sec-14-5"></a>

### 14.5. Respond to incidents and test the recovery

A useful runbook identifies the trigger, affected scope, coordinator, and status channel. Include verification queries, mitigation actions, stop conditions, rollback steps, and a test for recovery. During the incident, keep a timeline with a time zone. Separate observations from hypotheses. Assign each change an operator and a recheck time. Restore safely, preserve evidence, and avoid having several people change the same variable at once.

After a deployment, registration p99 rises. App CPU stays low while pool waits grow. One hypothesis is that a new query holds locks longer. Another is that the rollout multiplied connections beyond database capacity. Compare lock durations, open transactions, replica counts, and connections by version. If only the new query is slow, disable the new path and retest. If both versions slow as the overlap grows, pause expansion and reduce parallelism while preserving serving capacity. Adding app instances immediately could make contention worse.

Afterward, document affected users, how you estimated harm, the timeline, trigger, conditions that allowed propagation, detection, recovery, and remaining unknowns. Give each improvement an owner, deadline, and test. A reminder to be careful has no repeatable verification step. See [Google SRE on postmortems](https://sre.google/sre-book/postmortem-culture/).

For suspected exposure, assign coordination, technical response, and communications roles. Restrict access, preserve evidence under controlled access, and identify affected resources and identities. Distinguish potential exposure from confirmed access. Coordinate with whoever handles applicable notification obligations. After revoking or rotating keys, inspect derived credentials, recovery paths, old sessions, and signs of recurrence. [NIST SP 800-61 Rev. 3](https://csrc.nist.gov/pubs/sp/800/61/r3/final) connects incident response to ongoing preparation and risk management.

[Yuan et al., OSDI 2014](https://www.usenix.org/conference/osdi14/technical-sessions/presentation/yuan) analyzed 198 user-reported failures in five distributed systems, including error paths reproducible in small configurations. For TủĐề, test what happens when an authorization attribute is missing, an object write succeeds but the database fails, or a response disappears after commit. The study's sample cannot supply failure rates for this application.

**Lab.** In a test environment with synthetic data, create a restricted exam. Grant A access, deny B, warm the cache, then revoke A. Try the API, old links, previews, and exports just before and after expiry. Run a canary that changes the read path while an old worker remains active. Inject a missing class attribute in the new version. Write the stop conditions before running the drill.

**Expected results.** Under a per-request identity policy, B must receive no content through any path, even when A forwards a valid link. A plain bearer URL cannot meet that contract on its own, even with correct issuance checks. Under an issuance-only policy, B must be unable to obtain a link directly and A must receive no new link after the published revocation limit. Record the validity of existing links and bytes already received separately.

A missing class attribute should trigger denial by default and a sanitized internal reason. If a read violates policy, stop the rollout, close the path, address live links and cached copies, and determine the extent of exposure. Retest both versions and a restored dataset. Submit an evidence table with actor, object, version, time, expected decision, actual result, and reproduction steps.
