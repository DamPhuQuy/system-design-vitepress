if not __debug__:
    raise RuntimeError("Run this exercise without -O or PYTHONOPTIMIZE so its assertions execute")

from pathlib import Path
import sqlite3
db = sqlite3.connect(":memory:")
query = (Path(__file__).resolve().parent.parent / "duplicates.sql").read_text()
db.executescript("""
CREATE TABLE booking(class_id INTEGER, seat_id INTEGER, status TEXT);
INSERT INTO booking VALUES (1,2,'active'),(1,2,'cancelled'),(2,2,'active');
""")
assert db.execute(query).fetchall() == []
db.execute("INSERT INTO booking VALUES (1,2,'active')")
assert db.execute(query).fetchall() == [(1,2,2)]
db.close()
print("Clean and conflicting fixtures passed.")
