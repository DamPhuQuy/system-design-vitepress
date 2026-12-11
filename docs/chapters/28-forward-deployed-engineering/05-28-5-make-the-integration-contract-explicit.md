
<a id="sec-28-5"></a>

### 28.5. Make the integration contract explicit

**Customer-side rehearsal.** From the companion root run `python3 28-fde/rehearse.py --out my-customer` in a fresh location. It ingests local batches, rejects malformed and cross-tenant changes, preserves tombstones, evaluates a historical pilot and withdraws the feature without rewinding data. Inspect `decision.json`, the SQLite projection and `handover.md`. Have another person explain why the release decision follows from the cohort data.

The caller scope and manifest are trusted fixtures. A production connector must establish their authenticity. The archived cohort CSV is a separate example with its own screen-open counts. Use those counts when computing reach. The shorter example below isolates replay semantics.

A snapshot describes the full permitted state of one case at one revision. A patch describes a change that may depend on previous revisions. The distinction determines whether an older message can safely be skipped. Ask the source owner for counterexamples before implementing either assumption.

| Field or rule | Contract for this pilot |
|---|---|
| Identity | Pair an authenticated tenant identity with an opaque source ID. Preserve leading zeros. Never infer the tenant solely from a request body |
| Ordering | A strictly increasing integer revision per case covers each change. A given revision has one meaning. Wall-clock time alone cannot order concurrent edits |
| Shape | Schema version identifies the decoder. A snapshot includes all selected fields. Unknown required semantics stop that record and surface an exception |
| Delivery | Duplicates and reordering are possible. Persist an applied result or a durable, visible exception before advancing the delivery checkpoint |
| Deletion | A higher revision can withdraw a case. Remove sensitive derived content. Keep only a permitted deletion marker long enough to reject older deliveries |
| Replay | Agree on maximum replay age, source retention, backfill behavior and what happens when a checkpoint falls outside retained history |
| Verification | Compare tenant-scoped source IDs, versions, deletions and selected values at the same logical cut. Explain every mismatch |

For initial import, obtain a consistent snapshot and a matching change position when the source supports it. Retain changes during the copy. Apply later updates and compare both sides at a known position before serving. If the source supplies only periodic exports, process complete, identified batches with manifests and counts. A partial export cannot establish deletion. If no consistent cut exists, bound and report uncertainty, repeat reconciliation and avoid any promise of instant freshness.

Measure source health independently of the last imported record. A silent department may simply have no new work. A heartbeat or authoritative completion marker helps distinguish quiet from disconnected. A consumer may be caught up to a stalled publisher.

**Capacity check.** The source can return 200 records per page and permits 30 calls per minute for this identity. Ideal retrieval capacity is 100 records/s. At 80 new records/s, a backlog of 144,000 needs at least two hours to drain while arrivals continue. A second worker sharing the same quota cannot increase that ceiling. Partial pages, retries and write limits lengthen recovery. Compare the result with retention and the promised freshness window before signing up for a backfill.

#### Lab. Reconcile two tenants after replay

Use Python 3.11+ with SQLite. Save as `import_cases.py`. The tenant argument stands in for an already authenticated identity. Rows contain synthetic category codes. The fixture checks only the ordering and reconciliation rules. It omits network authentication, schema negotiation, durable delivery checkpoints and production deletion policy.

Predict the final state for both tenants. Then remove the tenant condition from a lookup in a disposable copy and explain which observation catches the mistake.

```python
if not __debug__:
    raise RuntimeError("Run this exercise without -O or PYTHONOPTIMIZE so its assertions execute")

import sqlite3

db = sqlite3.connect(":memory:")
db.executescript("""
CREATE TABLE current_case(
    tenant TEXT, ticket TEXT, rev INTEGER NOT NULL, category TEXT,
    PRIMARY KEY(tenant, ticket));
CREATE TABLE conflict(
    tenant TEXT, ticket TEXT, rev INTEGER NOT NULL,
    PRIMARY KEY(tenant, ticket, rev));
""")

def apply(tenant, ticket, rev, category):
    # None represents an explicit deletion in this narrow contract.
    with db:
        old = db.execute("""
          SELECT rev, category FROM current_case
          WHERE tenant=? AND ticket=?""", (tenant, ticket)).fetchone()
        if old and rev < old[0]:
            return "stale"
        if old and rev == old[0]:
            if category == old[1]:
                return "duplicate"
            db.execute("INSERT OR IGNORE INTO conflict VALUES(?,?,?)",
                       (tenant, ticket, rev))
            return "investigate"
        db.execute("""
          INSERT INTO current_case VALUES(?,?,?,?)
          ON CONFLICT(tenant,ticket) DO UPDATE SET
             rev=excluded.rev, category=excluded.category""",
          (tenant, ticket, rev, category))
        return "applied"

events = [
    ("east", "007", 3, "course"),
    ("west", "007", 1, "billing"),
    ("east", "007", 3, "course"),
    ("west", "007", 1, "course"),
    ("east", "007", 5, None),
    ("east", "007", 4, "course"),
]
results = [apply(*event) for event in events]
rows = db.execute("SELECT * FROM current_case ORDER BY tenant").fetchall()
issues = db.execute("SELECT * FROM conflict").fetchall()
print(results, rows, issues)
assert results == ["applied", "applied", "duplicate",
                   "investigate", "applied", "stale"]
assert rows == [("east", "007", 5, None), ("west", "007", 1, "billing")]
assert issues == [("west", "007", 1)]
db.close()
```

East remains deleted after an old update. West has incompatible values for the same revision. The stored billing value is merely the first one observed. Suppress suggestions for unresolved conflicts, consult the authority and record the repair before reopening the case. Matching row counts would have missed both the disputed value and any substitution of one tenant for another.

The example has a single writer. Multiple consumers could both read an old value before updating. Serialize by key or use storage-enforced conditional writes and conflict handling in one transaction. Repeat the two-session tests from Chapter 7. A production importer also needs a durable store and crash-safe checkpoints. See [Python SQLite transactions](https://docs.python.org/3/library/sqlite3.html).

**Change the contract.** The source now sends patches and sometimes resets revision numbers after a restore. Demonstrate why the fixture can lose a field or ignore a valid new update. Require a trusted source generation or a controlled resnapshot before resuming. Reconcile the old and new histories. If deletion policy forbids retaining identifiers, arrange an authoritative replay boundary that prevents old records from returning after erasure.

#### If the customer later requests direct writes

Give each deliberate assignment a stable intent ID. Record the source version the clerk reviewed. Require the source to check the version and authorize the action at the mutation boundary. An HTTP API can use [If-Match](https://www.rfc-editor.org/rfc/rfc9110.html#section-13.1.1) with a strong entity tag. A failed precondition prompts rereading and review. A local check followed by an unconditional remote write leaves a race.

A timeout after submission leaves the result unknown. Query by intent or retry within a documented idempotency contract. If the provider supports neither, hold the case for reconciliation. Disabling further writes cannot reverse an already committed assignment. Keep a correction path that preserves later legitimate edits. Real integration contracts vary. Compare [Stripe’s webhook guidance](https://docs.stripe.com/webhooks) on duplicate delivery, ordering and signature checks before assuming any of those behaviors in another API.
