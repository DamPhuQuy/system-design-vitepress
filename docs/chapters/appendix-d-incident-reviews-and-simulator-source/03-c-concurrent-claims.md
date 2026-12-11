
<a id="answer-c"></a>

### C. Concurrent claims

Preserve the receipt ledger, request and intent identities, provider records, deployment version and relevant timings under restricted access. Pause the affected redemption path if it can still issue conflicting commitments. Keep status lookup available. Tell customers which results are under review and how they can check without resubmitting. Reconcile issued benefits with the policy owner. Erasing an extra receipt can destroy evidence while leaving the external benefit intact.

A repeated notification could explain two reports with one receipt ID. Compare recipient and receipt identities. Repeated delivery of one customer intent could create two receipt IDs. Compare stable intent keys across attempts. Two distinct eligible intents with two committed receipts for one single-use code establish an inventory violation even if all communications worked.

In the forced trial both actors read one before either enters the write transaction. A writes zero and inserts receipt A. B later writes its own previously computed zero and inserts receipt B. Both transactions commit. The counter looks plausible. The oracle sees a balance of zero and two receipts. Each successful reply still matches a real row. Serializing individual writes did nothing to refresh the earlier decision. See [SQLite isolation](https://www.sqlite.org/isolation.html).

One local run used Python 3.12.16 and SQLite 3.53.1. The original and corrected programs ran concurrently against separate files. Treat timings as observations. The forced history supplies the regression case.

| Original trial | Started by two seconds | Codes violating conservation | What the comparison shows |
|---|---:|---:|---|
| 5/s, paired | 10 of 10 | 0 | This spacing missed the overlap |
| 500/s, paired | 1,000 of 1,000 | 500 | Every pair received two successes. The p95 start lag was about 0.31 ms |
| 500/s, distinct | 1,000 of 1,000 | 0 | Equal offered rate can have a different result when keys change |
| 500/s, distinct, three workers | 487 of 1,000 | 0 | The queue drained about 2.11 seconds after the window ended |
| Two forced readers | Outside the rate test | 1 | The defect needs only one overlapping pair |

The queued case has a simple bound. Each worker occupies at least roughly 12 ms per job under normal sleep behavior. Three workers can start and finish only about 250 jobs/s in steady state even before database overhead. Extra workers might improve this case while allowing more conflicting reads in the paired case. Queue growth and an invalid state can coexist.

Replace `if seen:` and its unconditional balance update with these lines. Leave the receipt insert inside the successful branch, followed by the existing result handling and commit. Keep the old read temporarily to preserve the forced schedule. Remove the unused read, barrier and artificial delay from the deployed path.

```python
        won = c.execute(
            "UPDATE coupon SET left_n=left_n-1 WHERE id=? AND left_n>0",
            (code,)
        ).rowcount
        if won == 1:
```

The eligibility predicate now runs where the write takes effect. Only a transaction that consumes a credit may issue a receipt. Both changes commit together. On error roll back and withhold success. For a permanently single-use coupon, a unique constraint on the receipt's coupon ID provides another check. A nonnegative balance constraint alone misses the original failure.

For a regression test replace the final call with the following. Run without Python optimization. Apply the same zero checks to the other four calls on the corrected version. The original forced case returns `(1, 0, 0)`. The corrected version returned three zeros in all five cases. The fast paired run produced 500 successes and 500 spent responses. The three-worker queue still drained late.

```python
if not __debug__:
    raise RuntimeError("Run this exercise without -O or PYTHONOPTIMIZE so its assertions execute")

result = run("pair", 0, force=True)
assert result == (0, 0, 0), result
```

An in-process mutex cannot protect independent hosts. On PostgreSQL, repeat the experiment through two service instances against one write authority. A simple conditional update by primary key under [Read Committed](https://www.postgresql.org/docs/current/transaction-iso.html) rechecks its predicate on a concurrently updated row after waiting for the updater to commit. Check the affected row or use `RETURNING`. Handle aborts and ambiguous replies explicitly. This argument assumes one row encodes the capacity. A rule spanning rows needs its own concurrency argument.

**Transfer test.** Give a tenant 50 credits shared by several campaign codes. Deliver one successful reply late enough for the client to retry through another host. Require one receipt per distinct successful intent and conservation across the whole tenant. Predict a failing history for a lock keyed only by coupon. Then implement your fix, replay the late request, and race tenants with both shared and disjoint keys. Report lock waits, distinct useful completions, duplicate effects and the final ledger. A strong solution explains which transaction protects the shared budget, how a retry recovers its original result and why unrelated tenants can still progress. A passing local SQLite trial leaves those production questions open.

[Return to incident C](#sec-23-9)
