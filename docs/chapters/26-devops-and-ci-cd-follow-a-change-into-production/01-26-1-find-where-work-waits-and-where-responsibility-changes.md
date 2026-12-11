
<a id="sec-26-1"></a>

### 26.1. Find where work waits and where responsibility changes

Take the last production change. Get times from the repository, build system, deployment history and application. Ask when somebody could first have known that the change was wrong. A missing answer usually identifies a useful improvement.

| Decision | Who needs to act? | Evidence they need |
|---|---|---|
| Is the change small enough to review? | Author and reviewer | Changed behavior, affected consumers, failure plan |
| Can we reproduce the candidate? | Build owner | Source revision, toolchain, dependencies, artifact identity |
| Can this environment accept it? | Service owner and deployment operator | Target identity, schema, permissions, available capacity |
| Can we expand exposure? | Release owner | User outcomes by version, representative traffic, remaining error budget |
| Should we stop distribution? | On-call engineer with explicit authority | A tested stop action, last compatible version, recipient history |
| Has the customer recovered? | Service owner and workflow owner | Reconciled outputs, customer confirmation and remaining exceptions |

One person can hold several roles. Name a backup for time-critical decisions. Write who can stop a release even when its author is offline. In a customer-managed environment, the customer may operate the final deployment. Agree on the evidence each side may share before trouble starts.

#### Measure elapsed time before buying faster runners

A change waits six hours for review, spends 30 minutes in review, waits 20 minutes for a runner, tests for ten minutes, waits three hours for a release window and takes ten minutes to deploy. With no overlap, elapsed time is 610 minutes. Active review, testing and deployment occupy 50 minutes. Under this local definition the active fraction is $50/610\approx8.2\%$. Halving test time saves five minutes. Removing one avoidable review delay could save hours. Check whether a release window absorbs the time saved.

For parallel jobs, follow the longest dependency path and include queueing. If unit tests take four minutes and integration tests take nine in parallel, a subsequent two-minute packaging step finishes in eleven minutes with free runners. Total runner use is fifteen runner-minutes. A change that reduces elapsed time can increase compute cost.

Keep changes small enough to integrate frequently. Merge behind a disabled flag when the new path can safely coexist. Keep the main branch releasable. If a shared check fails, assign someone to repair or revert promptly. Where several changes pass separately and fail together, test the proposed merged revision or use a merge queue. Long-lived branches postpone evidence about compatibility.

See [DORA on continuous integration](https://dora.dev/capabilities/continuous-integration/), [continuous delivery](https://dora.dev/capabilities/continuous-delivery/) and [team independence](https://dora.dev/capabilities/loosely-coupled-teams/). A practical test of independence is whether a team can release a compatible change while a neighboring team keeps its old version.
