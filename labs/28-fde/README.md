# Rehearse a customer deployment with no remote access

A university lets its own operator run your connector. The vendor receives only approved summaries. The sponsor wants to expand assisted ticket routing after seeing the overall result. Decide whether to proceed. Use Chapter 28 and the discovery and acceptance sheets in `../records`.

This local exercise uses fictional data and Python 3.11+ with SQLite. It makes no network requests. The original `importer.py` remains a shorter introduction to replay.

## First attempt

Before reading the implementation, inspect `fixtures/cohorts.csv` and the three exports. Predict whether the night shift meets the agreement. Write the expected state of ticket 007 at both sites after receiving the late update. Describe what must survive withdrawal of a release.

Run from the extracted archive root.

```sh
python3 28-fde/rehearse.py
python3 28-fde/rehearse.py --out my-field-evidence
```

The first command uses temporary files. The second requires a fresh output directory and leaves three local records.

- `site.db` contains the synthetic customer projection, checkpoints and feature configuration. Keep the database on site.
- `decision.json` contains file fingerprints, checks, cohort counts, reasons and the recommendation. Inspect fields and small counts before sharing any equivalent customer evidence.
- `handover.md` drafts a short operator update. It cannot establish customer consent or independent sign-off.

A successful test run can correctly recommend **HOLD**. A program failure instead means the rehearsal did not establish the expected behavior. Discard incomplete evidence and rerun in a fresh directory.

## Connector agreement and failure sequence

The fixture treats the caller scope and manifest as independently trusted inputs. Real deployments must authenticate the sender and bind the tenant, sequence, schema and expected contents to independently verified source evidence. A hash supplied beside a file can detect accidental changes. Anyone able to replace both can forge the pair.

Each CSV is a complete batch of individual full-state updates. Omission of a ticket has no deletion meaning. An explicit deletion stores a revision marker. Sequence numbers advance per tenant. Full ticket identity includes tenant, term and the zero-padded local ID. Keep the exact bytes of CSV fixtures because the manifest hashes them. Preserve LF line endings when copying the exercise into version control.

1. Reject a missing predecessor, truncated payload, incorrect count or mismatched tenant. Import both initial batches. Verify a forbidden cross-tenant access fails.
2. Reject reuse of an accepted sequence with different bytes. Inject a bad **last** row to prove earlier rows in the same transaction roll back together with the checkpoint. Cover a foreign tenant, conflicting revision and invalid deletion.
3. Switch East to shadow mode. Process a deletion, stale update, new assignment and duplicate. Replay the whole batch as if the acknowledgement disappeared. Verify one committed batch.
4. Evaluate an independent historical assisted pilot from the cohort file. These counts are supplied by the customer in this exercise. The tiny connector fixture cannot generate them.
5. Withdraw shadow operation in East. Check a delayed configuration change cannot re-enable it. Reopen read-only and inspect the manual route, deletion and West record. Withdrawal leaves the newest committed data and checkpoints in place. Restoring yesterday’s entire database could revive a deleted ticket.

The source promises each revision maps to one immutable payload. This compact projection detects conflicts at the latest revision and ignores older revisions. Detecting contradictory historical inputs requires a retained version ledger or source audit. An unchanged projection after a rejection may be stale. In a deployed system, quarantine conflicting batches outside the failed transaction, withhold affected suggestions until reconciliation and alert on freshness. Establish a replay boundary before removing deletion markers or accepting a reset source generation.

## Challenge the pilot decision

The example requires at least five percentage points of overall improvement and a decline of at most three points in each shift. The primary outcome counts timely correct handoffs across **all eligible cases**, including nonusers. Screen reach equals opened cases divided by eligible cases in the assisted arm. Reach alone does not measure correctness, sustained adoption or time saved.

For each arm, the minimum success fraction counts only confirmed successes. The maximum adds unresolved outcomes. The worst difference subtracts the highest possible baseline from the lowest possible assisted rate. The best difference does the opposite. These bounds account for missing outcomes only. The program compares exact fractions before rounding the displayed values.

Try the following variations on a copy. Keep the original fixture unchanged.

```sh
cp 28-fde/fixtures/cohorts.csv trial.csv
python3 28-fde/rehearse.py --score trial.csv
```

- Change the last unknown count from 0 to 12. Night performance could now pass or fail. Decide which labels to recover first.
- Change the last good count from 28 to 40 and restore unknown to zero. The numeric rule now allows **REVIEW ONLY**. Require separate evidence of tenant isolation, customer authorization, independent fallback and representative sampling before expansion.
- Remove a shift, duplicate a row or make good plus unknown exceed eligible. Each must fail validation. Aggregates alone cannot detect duplicate individuals across groups, missing eligible cases or biased assignment. Reconcile against an independent roster.

The scoring command prints a recommendation. A zero process exit means the supplied data could be scored. Never use exit status alone to authorize production.

## Independent handoff

Ask the receiving operator to reproduce the result in a new directory, inspect the persisted checkpoints and identify the disabled route. These read-only queries let them verify state independently.

```sh
python3 - <<'PY'
import sqlite3
db = sqlite3.connect("file:my-field-evidence/site.db?mode=ro", uri=True)
for sql in (
    "SELECT tenant,max(seq) FROM batch GROUP BY tenant ORDER BY tenant",
    "SELECT tenant,term,id,rev,team FROM ticket ORDER BY tenant,term,id",
    "SELECT tenant,mode,generation FROM config ORDER BY tenant",
):
    print(sql, db.execute(sql).fetchall())
db.close()
PY
```

Expect East at batch 2 and West at batch 1. East 007 remains deleted at revision 5. West 007 remains finance at revision 1. Both sites use manual mode. East has configuration generation 2.

Have the operator explain which evidence can leave the site and demonstrate the manual customer workflow in a separate approved test environment. Record help received, elapsed time, unresolved access issues and who may restart the pilot. The route check in this lab is a local decision function. Real authentication, staff behavior, queue availability, source writes, credential rotation and customer acceptance remain unverified.
