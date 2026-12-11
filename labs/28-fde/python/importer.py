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
