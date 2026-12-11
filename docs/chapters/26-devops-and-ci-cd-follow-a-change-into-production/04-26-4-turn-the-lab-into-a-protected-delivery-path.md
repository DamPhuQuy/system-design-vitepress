
<a id="sec-26-4"></a>

### 26.4. Turn the lab into a protected delivery path

A production release needs a trusted link between the reviewed change and the running service. Anyone who can replace both a package and its expected hash can defeat the lab check. Anyone who can change the privileged deployment script can decide what “verified” means.

#### Draw the trust boundaries

1. **Pull request.** Treat submitted code, build hooks, branch names and event text as untrusted input. Use an isolated disposable runner with read-only access where possible. Keep deployment secrets, internal network access and privileged caches away from it. Avoid executing a contributor’s checkout in a privileged event context. Pass untrusted strings as data instead of interpolating them into generated shell scripts.
2. **Protected build.** Review changes to workflows and build scripts. From the protected merged revision, resolve approved inputs, build, test the exact artifact and publish under an immutable digest. Scope registry write access to the package. Keep untrusted cache entries separate. Record the workflow revision, builder identity, base image digest and dependency lockfiles. A clean rebuild is useful when investigating cache contamination.
3. **Release authorization.** Bind approval to the candidate digest, target, configuration revision and migration plan. Verify them again at deployment. A later commit, mutable tag or edited environment setting may invalidate the original review. Serialize writers per environment. If a queued job is superseded, check whether it started a migration before canceling it.
4. **Runtime.** Give the serving process only its own data permissions. Keep deployment and signing authority elsewhere. The release job should reference secret versions through an approved store. Avoid putting values in images, logs, command traces, reports or plans. Rotate an exposed secret even if the log is later deleted.

For cloud deployment, a trusted job can request an OpenID Connect identity token and exchange it for a short-lived role session. Restrict the trust policy by issuer, audience and appropriately scoped subject or supported claims. Check the actual token shape for a protected environment. A subject naming an environment may leave branch restrictions to that environment’s policy. A job permission to mint a token is one link in the chain. The provider’s trust and permission policies determine what the job can change.

See [GitHub Actions secure use](https://docs.github.com/en/actions/reference/security/secure-use), [OIDC deployment guidance](https://docs.github.com/en/actions/how-tos/secure-your-work/security-harden-deployments/oidc-in-cloud-providers) and [deployment environments](https://docs.github.com/en/actions/concepts/workflows-and-actions/deployment-environments). Test that an unapproved branch cannot obtain deployment authority. Confirm denial through sanitized audit evidence.

#### Know what each piece of evidence proves

| Evidence | Question it helps answer | Remaining uncertainty |
|---|---|---|
| Content digest | Are these the expected bytes? | Who selected the expected digest? |
| Signed attestation | Which identity made this statement about the artifact? | Do we trust that identity and statement for this target? |
| Build provenance | Which builder, inputs and process produced this subject? | Were the builder and approved inputs trustworthy? |
| Software bill of materials (SBOM) | Which components might contain a disclosed defect? | Is the inventory complete, and is the affected path reachable? |
| Vulnerability scan | What did this scanner recognize with its database at that time? | Unknown flaws, configuration mistakes and false positives |
| Deployment record | Which version was requested for a target? | Did all instances actually start it and serve correct results? |

Verify the attestation signature or identity chain, subject digest, trusted builder, source repository and expected workflow or build parameters against a policy outside the candidate. An attestation produced by an arbitrary workflow in the same organization may fail that policy. See [SLSA artifact verification](https://slsa.dev/spec/v1.2/verifying-artifacts). Retain previous artifacts, relevant attestations and compatible configuration through the rollback period. Rescan deployed inventories when new advisories arrive.

#### A release record you can use at 03:00

For one service, persist a record like this outside the machine being replaced. The values are illustrative. Store full digests in a real record. Append transitions so a later success cannot erase the failed attempt.

```text
release       report-042
source        repository + merged commit + trusted workflow revision
candidate     artifact digest + provenance reference + test run
target        registrar / west / live
previous      report-041 + configuration revision 17
change        configuration 18, schema 7 compatible, flag initially off
exposure      one synthetic cohort, then a named pilot, then remaining tenants
stop          any count mismatch, unauthorized read or lost reconciliation signal
reversal      disable distribution, restore compatible 041, replay affected batches
owner         release lead and backup on call
evidence      actual start, versions observed, cohort totals, decision and UTC time
```

For a Kubernetes service, store the candidate image by digest in the deployment specification. Check rollout status, observed revision and serving Pod images. Multi-platform images can have a parent index digest and different child image digests. Resolve the correct platform before declaring a mismatch. For a VPS, have the target fetch the approved artifact, verify it, start it with compatible settings, exercise it privately and then switch routing. A single-host batch task can use the simpler pointer approach when its failure assumptions hold.

Treat missing user evidence as a reason to pause expansion. For a low-volume cohort, wait through the relevant business operation or use a controlled synthetic case with known expected state. A green readiness probe and zero observed failures in zero requests say little. Use [14.3–14.4](#sec-14-3) to design version compatibility and estimate exposure.
