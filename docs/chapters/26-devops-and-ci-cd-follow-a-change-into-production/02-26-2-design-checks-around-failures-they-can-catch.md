
<a id="sec-26-2"></a>

### 26.2. Design checks around failures they can catch

Continuous integration (CI) gives frequent evidence that a change works with shared code. Continuous delivery (CD) keeps an identifiable candidate ready for release. A person may decide when to deploy. Continuous deployment automates that final decision for changes meeting policy. Deployment installs a version. Release exposes behavior. A disabled feature can follow a different clock from the binary that contains it.

| Stage | Failure to catch | Stop rule |
|---|---|---|
| Before merge | Broken invariant, incompatible API, leaked credential | Block merge and assign an owner |
| Merged revision | Interaction with another change, non-reproducible dependencies | Stop publication or quarantine the candidate |
| Packaged artifact | Missing resource, wrong entry point, unsupported runtime | Run the actual package in a clean environment |
| Staging | Permission, migration, network or configuration mismatch | Exercise both an allowed and a denied operation |
| Limited exposure | Tenant-specific regression, slow path, duplicate effects | Hold or reverse on a predefined signal |
| After rollout | Delayed messages, old clients, data drift, operational burden | Reconcile beyond the longest relevant delay |

An early check should give a specific explanation cheaply. A slower test earns its place when it catches failures cheaper checks miss. A passing mock cannot establish that the real database enforces transaction isolation. A passing database test cannot establish that the cloud role can connect. Use [Chapter 19](#sd-19) to choose independent correctness checks.

**Flaky tests.** Preserve the first failure, environment, seed and retry result. Suppose a correct revision faces 100 independent checks, each falsely failing with probability 0.005. The chance of at least one false failure is $1-(1-0.005)^{100}\approx39.4\%$. Shared runners can correlate failures. Estimate the observed rate from repeated runs of unchanged inputs. Separate infrastructure errors from assertion failures. If you temporarily quarantine a test, give it an owner, an expiry and equivalent protection for serious risks. Unlimited retries can make a real race appear fixed.

**Build once and promote the same bytes.** A commit identifies source. A digest identifies artifact bytes. The same source can produce different bytes when the compiler, build time or base image changes. Identical bytes can behave differently under different flags or credentials. Record both identities and the environment. Reproducible builds help verify the build process. Promotion preserves the exact candidate that passed a particular test.
