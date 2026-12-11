import labcommon.SqliteDb;

import java.util.*;

public class Importer {
    static String apply(SqliteDb db, String tenant, String ticket, long rev, String category) {
        db.exec("BEGIN");
        try {
            var oldOpt = db.queryOne("SELECT rev, category FROM current_case WHERE tenant=? AND ticket=?", tenant, ticket);
            if (oldOpt.isPresent()) {
                Object[] old = oldOpt.get();
                long oldRev = (long) old[0];
                if (rev < oldRev) {
                    db.exec("COMMIT");
                    return "stale";
                }
                if (rev == oldRev) {
                    if (Objects.equals(category, old[1])) {
                        db.exec("COMMIT");
                        return "duplicate";
                    }
                    db.exec("INSERT OR IGNORE INTO conflict VALUES(?,?,?)", tenant, ticket, rev);
                    db.exec("COMMIT");
                    return "investigate";
                }
            }
            db.exec("INSERT INTO current_case VALUES(?,?,?,?) ON CONFLICT(tenant,ticket) DO UPDATE SET rev=excluded.rev, category=excluded.category",
                    tenant, ticket, rev, category);
            db.exec("COMMIT");
            return "applied";
        } catch (RuntimeException ex) {
            try { db.exec("ROLLBACK"); } catch (RuntimeException ignored) {}
            throw ex;
        }
    }

    static void check(boolean ok, String msg) {
        if (!ok) throw new AssertionError(msg);
    }

    public static void main(String[] args) {
        try (SqliteDb db = SqliteDb.open(":memory:")) {
            db.execScript("""
                CREATE TABLE current_case(tenant TEXT, ticket TEXT, rev INTEGER NOT NULL, category TEXT, PRIMARY KEY(tenant, ticket));
                CREATE TABLE conflict(tenant TEXT, ticket TEXT, rev INTEGER NOT NULL, PRIMARY KEY(tenant, ticket, rev));
            """);
            record Ev(String t, String tk, long rev, String cat) {}
            var events = List.of(
                new Ev("east", "007", 3, "course"),
                new Ev("west", "007", 1, "billing"),
                new Ev("east", "007", 3, "course"),
                new Ev("west", "007", 1, "course"),
                new Ev("east", "007", 5, null),
                new Ev("east", "007", 4, "course")
            );
            List<String> results = new ArrayList<>();
            for (var e : events) results.add(apply(db, e.t(), e.tk(), e.rev(), e.cat()));
            System.out.println(results);
            check(results.equals(List.of("applied", "applied", "duplicate", "investigate", "applied", "stale")), "results");
            var rows = db.query("SELECT tenant, ticket, rev, category FROM current_case ORDER BY tenant");
            check(rows.size() == 2 && "east".equals(rows.get(0)[0]) && (long) rows.get(0)[2] == 5L && rows.get(0)[3] == null
                  && "west".equals(rows.get(1)[0]) && (long) rows.get(1)[2] == 1L && "billing".equals(rows.get(1)[3]), "rows");
            var issues = db.query("SELECT tenant, ticket, rev FROM conflict");
            check(issues.size() == 1 && "west".equals(issues.get(0)[0]) && "007".equals(issues.get(0)[1]) && (long) issues.get(0)[2] == 1L, "issues");
        }
    }
}
