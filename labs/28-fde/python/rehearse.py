"""Offline practice only. Every identity, approval and case is synthetic."""
import argparse
import csv
from collections import Counter
from contextlib import closing
from fractions import Fraction
from hashlib import sha256
import io
import json
from pathlib import Path
import re
import sqlite3
import tempfile

HERE = Path(__file__).resolve().parent
DATA = HERE.parent / "fixtures"
SITES = ("east", "west")


class Rejected(ValueError):
    pass


def need(condition, reason):
    if not condition:
        raise Rejected(reason)


def check(condition, reason):
    if not condition:
        raise RuntimeError(reason)


def fixture_manifest(tenant, sequence, payload):
    # Exercise fault injection only. Real operators must obtain trusted manifests
    # independently of the file under test.
    return dict(tenant=tenant, sequence=sequence,
                rows=len(list(csv.reader(io.StringIO(payload.decode()))))-1,
                sha256=sha256(payload).hexdigest())


def parse(payload, fields):
    try:
        reader = csv.reader(io.StringIO(payload.decode("utf-8"), newline=""), strict=True)
        need(next(reader, []) == fields.split(), "schema")
        rows = list(reader)
        need(all(len(r) == len(fields.split()) for r in rows), "column count")
        return rows
    except (UnicodeError, csv.Error) as error:
        raise Rejected("encoding or quoting") from error


def setup(db):
    db.executescript("""
      CREATE TABLE batch(tenant TEXT, seq INTEGER, digest TEXT, PRIMARY KEY(tenant, seq));
      CREATE TABLE ticket(tenant TEXT, term TEXT, id TEXT, rev INTEGER, team TEXT,
                          PRIMARY KEY(tenant, term, id));
      CREATE TABLE config(tenant TEXT PRIMARY KEY, mode TEXT, generation INTEGER);
      INSERT INTO config VALUES ('east','manual',0), ('west','manual',0);
    """)


def ingest(db, scope, manifest, payload):
    # Scope is supplied separately to model a verified integration identity.
    need(scope in SITES and scope == manifest["tenant"], "scope")
    seq = manifest["sequence"]
    need(type(seq) is int and seq > 0, "sequence")
    digest = sha256(payload).hexdigest()
    need(digest == manifest["sha256"], "checksum")
    rows = parse(payload, "tenant term ticket revision action team")
    need(type(manifest["rows"]) is int and len(rows) == manifest["rows"], "row count")
    counts = Counter()
    with db:
        db.execute("BEGIN IMMEDIATE")
        existing = db.execute("SELECT digest FROM batch WHERE tenant=? AND seq=?",
                              (scope, seq)).fetchone()
        if existing:
            need(existing[0] == digest, "changed batch")
            return {"replayed_batch": 1}
        last = db.execute("SELECT coalesce(max(seq),0) FROM batch WHERE tenant=?",
                          (scope,)).fetchone()[0]
        need(seq == last + 1, "gap")
        for tenant, term, ticket, revision, action, team in rows:
            need(tenant == scope, "foreign row")
            need(re.fullmatch(r"[0-9]{4}[AB]", term) and
                 re.fullmatch(r"[0-9]{3}", ticket), "identity")
            need(re.fullmatch(r"[1-9][0-9]{0,8}", revision), "revision")
            need((action == "delete" and team == "") or
                 (action == "upsert" and team in {"registrar", "finance", "advising"}), "action")
            value = team or None
            rev = int(revision)
            key = (tenant, term, ticket)
            old = db.execute("SELECT rev,team FROM ticket WHERE tenant=? AND term=? AND id=?",
                             key).fetchone()
            if old and rev < old[0]:
                counts["stale"] += 1
                continue
            if old and rev == old[0]:
                need(old[1] == value, "revision conflict")
                counts["same_revision"] += 1
                continue
            db.execute("INSERT INTO ticket VALUES (?,?,?,?,?) ON CONFLICT(tenant,term,id) "
                       "DO UPDATE SET rev=excluded.rev,team=excluded.team", (*key, rev, value))
            counts["applied"] += 1
        db.execute("INSERT INTO batch VALUES (?,?,?)", (scope, seq, digest))
    return dict(counts)


def read_ticket(db, scope, tenant, term, ticket):
    need(scope in SITES and scope == tenant, "scope")
    return db.execute("SELECT rev,team FROM ticket WHERE tenant=? AND term=? AND id=?",
                      (scope, term, ticket)).fetchone()


def switch(db, scope, expected, mode):
    need(mode in ("manual", "shadow"), "mode")
    with db:
        result = db.execute("UPDATE config SET mode=?,generation=generation+1 "
                            "WHERE tenant=? AND generation=?", (mode, scope, expected))
        need(result.rowcount == 1, "stale change")


def route(db, tenant, term, ticket):
    mode = db.execute("SELECT mode FROM config WHERE tenant=?", (tenant,)).fetchone()
    need(mode is not None, "scope")
    row = read_ticket(db, tenant, tenant, term, ticket)
    if row is None or row[1] is None:
        return "unavailable"
    return "manual queue" if mode[0] == "manual" else "shadow only"


def score(payload):
    cells = {}
    required = {(s, a) for s in ("day","night") for a in ("existing","assisted")}
    for shift, arm, *values in parse(payload, "shift arm eligible opened good unknown"):
        key = shift, arm
        need(key in required and key not in cells, "cohort identity")
        need(all(re.fullmatch("[0-9]{1,9}", v) for v in values), "counts")
        n, opened, good, unknown = map(int, values)
        need(n > 0 and opened <= n and good+unknown <= n and
             (arm != "existing" or opened == 0), "denominator")
        cells[key] = n, opened, good, unknown
    need(set(cells) == required, "missing cohort")
    output = {}
    reasons = []
    for arm in ("existing","assisted"):
        cells["all",arm] = tuple(x+y for x,y in zip(cells["day",arm], cells["night",arm]))
    for shift in ("day","night","all"):
        n0, _, g0, u0 = cells[shift,"existing"]
        n1, opened, g1, u1 = cells[shift,"assisted"]
        low = Fraction(g1,n1)-Fraction(g0+u0,n0)
        high = Fraction(g1+u1,n1)-Fraction(g0,n0)
        threshold = Fraction(5 if shift=="all" else -3,100)
        if high < threshold:
            reasons.append(shift + " fails even in the best case")
        elif low < threshold:
            reasons.append(shift + " has unresolved outcomes spanning the threshold")
        output[shift] = dict(existing=list(cells[shift,"existing"]),
                             assisted=list(cells[shift,"assisted"]),
                             reach_pct=round(float(Fraction(opened,n1)*100),2),
                             delta_pp=[round(float(v*100),2) for v in (low,high)])
    return {"recommendation": "HOLD" if reasons else "REVIEW ONLY", "reasons": reasons,
            "columns": ["eligible","opened","good","unknown"], "cohorts": output}


def state(db):
    return [list(db.execute("SELECT * FROM "+table+" ORDER BY rowid"))
            for table in ("batch","ticket","config")]


def exercise(out):
    manifests = json.loads((DATA/"manifests.json").read_text())
    east = (DATA/"east-1.csv").read_bytes()
    west = (DATA/"west-1.csv").read_bytes()
    second = (DATA/"east-2.csv").read_bytes()
    m1, mw, m2 = [manifests[f] for f in ("east-1.csv","west-1.csv","east-2.csv")]
    cohort = (DATA/"cohorts.csv").read_bytes()
    events = []
    path = out/"site.db"
    with closing(sqlite3.connect(path)) as db:
        setup(db)

        def reject(reason, fn, *args):
            before = state(db)
            try:
                fn(*args)
            except Rejected as error:
                check(str(error) == reason, f"unexpected rejection: {error}")
            else:
                raise RuntimeError("accepted invalid input: "+reason)
            check(before == state(db), "rejection changed local state")
            events.append({"rejected":reason,"state_unchanged":True})

        reject("gap", ingest, db, "east", m2, second)
        reject("checksum", ingest, db, "east", m1, east[:-12])
        reject("row count", ingest, db, "east", dict(m1, rows=3), east)
        reject("scope", ingest, db, "west", m1, east)
        for site, manifest, data in [("east",m1,east),("west",mw,west)]:
            check(ingest(db,site,manifest,data)=={"applied":2}, "initial import")
        reject("scope", read_ticket, db, "east","west","2026B","007")
        check(read_ticket(db,"west","west","2026B","007")== (1,"finance"), "wrong tenant")
        altered = east.replace(b"registrar",b"advising")
        reject("changed batch", ingest, db, "east", fixture_manifest("east",1,altered), altered)
        for reason, suffix in [
            ("foreign row",b"west,2026B,111,1,upsert,finance\n"),
            ("revision conflict",b"east,2026B,008,2,upsert,finance\n"),
            ("action",b"east,2026B,007,6,delete,finance\n")]:
            broken = second + suffix
            reject(reason, ingest, db, "east", fixture_manifest("east",2,broken), broken)
        switch(db,"east",0,"shadow")
        check(route(db,"east","2026B","008")=="shadow only","shadow switch")
        result = ingest(db,"east",m2,second)
        check(result == {"applied":2,"stale":1,"same_revision":1},"ordering")
        events.append({"east_batch_2":result})
        check(ingest(db,"east",m2,second)=={"replayed_batch":1},"lost reply replay")
        reject("missing cohort", score, cohort.rsplit(b"\n",2)[0])
        reject("denominator", score, cohort.replace(b"60,18,28,0",b"60,18,28,55"))
        approve = cohort.replace(b"60,18,28,0", b"60,18,40,0")
        check(score(approve)["recommendation"]=="REVIEW ONLY","review condition")
        unclear = score(cohort.replace(b"60,18,28,0", b"60,18,28,12"))
        check(unclear["reasons"] == ["night has unresolved outcomes spanning the threshold"],
              "uncertainty condition")
        outcome = score(cohort)
        check(outcome["reasons"] == ["night fails even in the best case"],"expected night regression")
        before = state(db)[:2]
        switch(db,"east",1,"manual")
        reject("stale change",switch,db,"east",1,"shadow")
        check(before==state(db)[:2],"withdrawal changed source facts")
    with closing(sqlite3.connect(path.as_uri()+"?mode=ro",uri=True)) as db:
        check(read_ticket(db,"east","east","2026B","007")== (5,None),"deletion lost")
        check(read_ticket(db,"west","west","2026B","007")== (1,"finance"),"tenant changed")
        check(route(db,"east","2026B","007")=="unavailable","deleted item returned")
        check(route(db,"east","2026B","008")=="manual queue","fallback failed")
        check(list(db.execute("SELECT * FROM config ORDER BY tenant")) ==
              [("east","manual",2),("west","manual",0)],"unexpected rollout")
        events.append({"reopened_read_only":True, "manual_route":True,
                       "deletion_preserved":True, "west_unchanged":True})
    evidence = dict(synthetic=True, package_sha256={f.name:sha256(f.read_bytes()).hexdigest()
                    for f in sorted(DATA.iterdir()) if f.is_file()},
                    checks=events, decision=outcome, customer_acceptance="unverified")
    (out/"decision.json").write_text(json.dumps(evidence,indent=2)+"\n", encoding="utf-8")
    lines = ["# Synthetic customer handover", "", "Expansion decision **"+outcome["recommendation"]+"**.",
             "", "| Shift | Screen reach | Change in timely correct handoffs, percentage points |",
             "|---|---:|---:|"]
    for shift,row in outcome["cohorts"].items():
        low,high=row["delta_pp"]
        lines.append(f"| {shift} | {row['reach_pct']}% | {low} to {high} |")
    lines.extend(["", "The overall gain hides worse night outcomes. Keep the manual queue. "
                  "The east connector returned to manual mode at generation 2. West stayed at generation 0. "
                  "The data checkpoint advanced independently of the feature switch. "
                  "Reopening the local copy preserved the deletion and selected the manual route.",
                  "", "The desk lead should review night cases and access mapping with the site operator, "
                  "then repeat the comparison. These counts alone cannot identify the cause. "
                  "The real queue, customer acceptance, identity enforcement and incident contacts remain unverified.",
                  "", "Before authorizing another trial, record the receiving operator, observed recovery time, "
                  "independent evidence, open risks, next review date and explicit decision."])
    (out/"handover.md").write_text("\n".join(lines)+"\n", encoding="utf-8")
    print("FDE exercise passed. Expected expansion decision:",outcome["recommendation"])
    print("Rejected and verified unchanged:",sum("rejected" in e for e in events))
    for shift,row in outcome["cohorts"].items():
        print(shift,"reach %",row["reach_pct"],"change in percentage points",row["delta_pp"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--out",type=Path,help="retain evidence in a new directory")
    group.add_argument("--score",type=Path,help="score a separate aggregate CSV")
    args=parser.parse_args()
    if args.score:
        try:
            print(json.dumps(score(args.score.read_bytes()),indent=2))
        except Rejected as error:
            parser.error(str(error))
    elif args.out:
        args.out.mkdir(mode=0o700)
        exercise(args.out.resolve())
        print("Evidence directory",args.out.resolve())
    else:
        with tempfile.TemporaryDirectory() as tmp:
            exercise(Path(tmp).resolve())
