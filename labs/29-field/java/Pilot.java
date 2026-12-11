import labcommon.SqliteDb;

import java.util.*;

public class Pilot {
    record Ev(String site, long slot, long flag, long received) {}
    static final class Counts {
        int expected, issues, missing, late, timely, alerts, useful;
    }

    static void require(boolean ok, String msg) {
        if (!ok) throw new IllegalArgumentException(msg);
    }

    static String load(SqliteDb db, String scope, Ev ev) {
        require(ev.site().equals(scope), "wrong site");
        require(ev.flag() == 0 || ev.flag() == 1, "unknown label");
        var sched = db.queryOne("SELECT due FROM expected WHERE site=? AND slot=?", ev.site(), ev.slot());
        require(sched.isPresent(), "unscheduled");
        require(ev.received() >= (long) sched.get()[0], "invalid clock");
        db.exec("BEGIN");
        try {
            int inserted = db.exec("INSERT INTO observed VALUES(?,?,?,?) ON CONFLICT(site,slot) DO NOTHING",
                                   ev.site(), ev.slot(), ev.flag(), ev.received());
            if (inserted == 0) {
                long prior = (long) db.queryOne("SELECT flag FROM observed WHERE site=? AND slot=?", ev.site(), ev.slot()).orElseThrow()[0];
                require(prior == ev.flag(), "conflicting replay");
            }
            db.exec("COMMIT");
            return inserted > 0 ? "new" : "duplicate";
        } catch (RuntimeException ex) {
            try { db.exec("ROLLBACK"); } catch (RuntimeException ignored) {}
            throw ex;
        }
    }

    static Counts measure(SqliteDb db, String site) {
        Counts c = new Counts();
        for (Object[] r : db.query(
                "SELECT e.truth, o.flag, o.first_seen-e.due FROM expected e LEFT JOIN observed o USING(site,slot) WHERE e.site=?",
                site)) {
            int truth = (int) (long) r[0];
            c.expected++;
            c.issues += truth;
            if (r[2] == null) c.missing++;
            else if ((long) r[2] > 60) c.late++;
            else {
                int flag = (int) (long) r[1];
                c.timely++;
                c.alerts += flag;
                c.useful += truth * flag;
            }
        }
        return c;
    }

    static String ratio(int n, int d) {
        return d == 0 ? "undefined" : String.format("%d/%d = %.1f%%", n, d, 100.0 * n / d);
    }

    static void report(String site, Counts c) {
        System.out.printf("%s timely %s late %d missing %d precision %s workflow recall %s%n",
            site, ratio(c.timely, c.expected), c.late, c.missing, ratio(c.useful, c.alerts), ratio(c.useful, c.issues));
    }

    public static void main(String[] args) {
        if (args.length != 1 || !List.of("normal", "link", "drift").contains(args[0])) {
            System.err.println("usage: Pilot <normal|link|drift>");
            System.exit(1);
        }
        String mode = args[0];
        try (SqliteDb db = SqliteDb.open(":memory:")) {
            db.execScript("""
                CREATE TABLE expected(site TEXT, slot INTEGER, due INTEGER, truth INTEGER, PRIMARY KEY(site,slot));
                CREATE TABLE observed(site TEXT, slot INTEGER, flag INTEGER, first_seen INTEGER, PRIMARY KEY(site,slot));
            """);
            List<Ev> events = new ArrayList<>();
            for (String site : List.of("A", "B")) {
                for (long i = 0; i < 100; i++) {
                    long due = 120 * i;
                    long issue = (i % 10 == 0) ? 1 : 0;
                    long flag = (!"drift".equals(mode) || "A".equals(site)) ? issue : ((i % 10 == 1) ? 1 : 0);
                    db.exec("INSERT INTO expected VALUES(?,?,?,?)", site, i, due, issue);
                    long delay = 10;
                    if ("link".equals(mode) && "B".equals(site)) {
                        if (i >= 30 && i < 35) continue;
                        if (i >= 10 && i < 30) delay += (30 - i) * 120;
                    }
                    events.add(new Ev(site, i, flag, due + delay));
                    if (i % 5 == 0) events.add(new Ev(site, i, flag, due + delay + 1));
                }
            }
            events.sort(Comparator.comparingLong(Ev::received));
            Map<String, Integer> cnt = new LinkedHashMap<>();
            for (Ev e : events) cnt.merge(load(db, e.site(), e), 1, Integer::sum);
            System.out.println(mode + " " + cnt);

            Counts totals = new Counts();
            for (String site : List.of("A", "B")) {
                Counts c = measure(db, site);
                report(site, c);
                totals.expected += c.expected; totals.issues += c.issues;
                totals.missing += c.missing; totals.late += c.late;
                totals.timely += c.timely; totals.alerts += c.alerts; totals.useful += c.useful;
            }
            report("fleet", totals);
            if (totals.expected != 200 || !cnt.get("new").equals(totals.timely + totals.late)) {
                throw new AssertionError("count mismatch");
            }
            var exp = Map.of(
                "normal", List.of(200, 0, 0, 20),
                "link", List.of(175, 20, 5, 17),
                "drift", List.of(200, 0, 0, 10)
            ).get(mode);
            if (!List.of(totals.timely, totals.late, totals.missing, totals.useful).equals(exp)) {
                throw new AssertionError("unexpected outcomes");
            }

            var before = db.query("SELECT * FROM observed ORDER BY site,slot").stream().map(Arrays::asList).toList();
            record Bad(String scope, Ev ev, String reason) {}
            for (var tc : List.of(
                    new Bad("B", new Ev("A", 0, 1, 12), "wrong site"),
                    new Bad("A", new Ev("A", 0, 0, 12), "conflicting replay"),
                    new Bad("A", new Ev("A", 100, 1, 13000), "unscheduled"),
                    new Bad("A", new Ev("A", 2, 1, 1), "invalid clock"),
                    new Bad("A", new Ev("A", 3, 3, 370), "unknown label"))) {
                boolean caught = false;
                try { load(db, tc.scope(), tc.ev()); } catch (IllegalArgumentException ex) {
                    caught = tc.reason().equals(ex.getMessage());
                }
                if (!caught) throw new AssertionError("wrong rejection: " + tc.reason());
            }
            var after = db.query("SELECT * FROM observed ORDER BY site,slot").stream().map(Arrays::asList).toList();
            if (!before.equals(after)) throw new AssertionError("bad request changed state");
            System.out.println("five rejection checks passed");
        }
    }
}
