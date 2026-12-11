# Release a report and recover from a bad change

Use the extracted `SystemDesign_Labs` folder as the working directory. The automated rehearsal needs Linux, Bash, GNU core utilities and Python 3.11+ with the standard library. All deployment targets are temporary directories on the local machine. No network or account is needed for the local commands.

## Run the failure exercise

```sh
python3 26-delivery/rehearse.py test
```

The rehearsal copies the Chapter 26 scripts to temporary storage. It builds the original report, then introduces a bug that ignores negative cancellations. The staging fixture still returns 100. The live fixture rejects 104. The exercise switches back to the previous digest and verifies the original result. It then rejects a stale approval, a tampered package, the bug under the strengthened test, a mismatched transfer digest and a mismatched source revision. Finally it promotes the corrected candidate and reads 100.

A failed expectation returns a nonzero status. A production operator would also need to find and correct earlier reports. Decide who owns that correction before you try the next exercise.

## Split staging from promotion

Use **only a candidate from your own trusted run**. Promotion executes Python from the package. An attacker able to replace both the payload and its digest could supply arbitrary code. The digest checks transfer integrity within a trusted workflow. It cannot authenticate a sender.

```sh
d=$(mktemp -d)
python3 26-delivery/rehearse.py stage "$d/candidate.json"
python3 -c 'import json,sys; x=json.load(open(sys.argv[1])); print(x["revision"],x["sha256"])' "$d/candidate.json"
# Review the source, staging result and digest before continuing.
python3 26-delivery/rehearse.py promote "$d/candidate.json"
```

Stage runs the failure exercise, then exports the corrected package after testing it. Promotion creates a fresh baseline, verifies the staged candidate and switches the local pointer to those exact bytes. It probes the result and tries to reverse a failed switch under the expected-current check. Record the digest in both outputs. Independent builds can differ because the archive includes timestamps. The small JSON file stays in your temporary directory for inspection. Each target disappears at command exit.

For a negative test, make a copy of the JSON record and change only its digest. Promotion should fail before switching to the candidate. Try an interrupted report that was already emailed. What evidence would you need beyond a successful rollback?

## Optional GitHub Actions exercise

The archive contains two workflows with different contexts.

- `26-delivery/check.yml` is the narrow example from the book. It assumes a standalone report repository containing a prepared source tree and a root-level CI script. Leave it in place for the combined lab.
- `.github/workflows/practice.yml` is the integrated workflow for a repository whose root is the extracted lab folder. Include the hidden directory. It runs `bash check_local.sh` for pull requests, pushes to main and manual dispatch. Only an opt-in manual dispatch on main can stage the optional promotion. The jobs use ephemeral GitHub-hosted Linux runners, read-only repository contents access and no deployment credentials. Hosted minutes can incur charges.

Before enabling optional promotion in a repository you administer, review the pinned checkout action and protect main and workflow changes. Configure an environment named `practice-live` with required reviewers, restrictions to main and prevention of self-review where supported. Test that a dispatch actually waits for a reviewer. Referencing an environment in YAML alone does **not** configure approval rules. An absent environment can be created without protections. If the required controls are unavailable, keep the opt-in variable unset and practice the review locally.

After configuring protections, set the repository variable `LAB_CD_ENABLED` to the exact string `true`. Dispatch the workflow on main with `promote` selected. Inspect the staging summary, source revision, digest and failure evidence. Reject one deployment and check that promotion never ran. Approve a separate run and match its final digest and business probe. Unset the variable to disable further optional promotions.

The staged package is tiny and synthetic. The lab passes it through a same-run job output, capped at 16 KiB of raw package bytes. Never use this channel for secrets or customer data. Missing or malformed output stops promotion. A real deployment would normally use an immutable artifact store, independent provenance verification, durable environment state, authorization at the deployment target, compatible schema changes and a recovery procedure for partial effects. A successful exercise proves none of those controls.

See GitHub’s [deployment environments](https://docs.github.com/en/actions/concepts/workflows-and-actions/deployment-environments), [protection settings](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments) and [job outputs](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/pass-job-outputs).

The local rehearsal and the stage-to-promotion shell steps were exercised on Linux. No hosted workflow, approval, registry or external deployment was run for this edition.
