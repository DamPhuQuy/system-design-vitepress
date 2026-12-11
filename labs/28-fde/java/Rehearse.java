import labcommon.Json;
import labcommon.SqliteDb;

import java.io.IOException;
import java.math.BigInteger;
import java.nio.ByteBuffer;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.MessageDigest;
import java.util.*;

public class Rehearse {
    static final class Rejected extends RuntimeException {
        Rejected(String reason) { super(reason); }
    }

    static void need(boolean cond, String reason) {
        if (!cond) throw new Rejected(reason);
    }

    static void check(boolean cond, String reason) {
        if (!cond) throw new RuntimeException(reason);
    }

    static String sha256(byte[] b) {
        try {
            byte[] h = MessageDigest.getInstance("SHA-256").digest(b);
            StringBuilder sb = new StringBuilder();
            for (byte x : h) sb.append(String.format("%02x", x));
            return sb.toString();
        } catch (Exception e) { throw new RuntimeException(e); }
    }

    static List<List<String>> parseCsvStrict(String text) {
        List<List<String>> rows = new ArrayList<>();
        List<String> row = new ArrayList<>();
        StringBuilder field = new StringBuilder();
        boolean inQuotes = false, fieldStart = true;
        for (int i = 0; i < text.length(); i++) {
            char ch = text.charAt(i);
            if (inQuotes) {
                if (ch == '"') {
                    if (i + 1 < text.length() && text.charAt(i + 1) == '"') {
                        field.append('"');
                        i++;
                    } else inQuotes = false;
                } else field.append(ch);
                fieldStart = false;
            } else if (ch == '"' && fieldStart) {
                inQuotes = true;
                fieldStart = false;
            } else if (ch == '"') {
                throw new Rejected("encoding or quoting");
            } else if (ch == ',') {
                row.add(field.toString());
                field.setLength(0);
                fieldStart = true;
            } else if (ch == '\n' || ch == '\r') {
                if (ch == '\r' && i + 1 < text.length() && text.charAt(i + 1) == '\n') i++;
                row.add(field.toString());
                rows.add(row);
                row = new ArrayList<>();
                field.setLength(0);
                fieldStart = true;
            } else {
                field.append(ch);
                fieldStart = false;
            }
        }
        if (inQuotes) throw new Rejected("encoding or quoting");
        if (!fieldStart || !row.isEmpty()) {
            row.add(field.toString());
            rows.add(row);
        }
        return rows;
    }

    static List<List<String>> parseTable(byte[] payload, String fields) {
        String text;
        try {
            text = StandardCharsets.UTF_8.newDecoder()
                .onMalformedInput(CodingErrorAction.REPORT)
                .onUnmappableCharacter(CodingErrorAction.REPORT)
                .decode(ByteBuffer.wrap(payload)).toString();
        } catch (Exception e) {
            throw new Rejected("encoding or quoting");
        }
        List<String> expected = Arrays.asList(fields.split(" "));
        List<List<String>> all = parseCsvStrict(text);
        need(!all.isEmpty() && all.get(0).equals(expected), "schema");
        List<List<String>> rows = all.subList(1, all.size());
        for (var r : rows) need(r.size() == expected.size(), "column count");
        return rows;
    }

    record Manifest(String tenant, long sequence, long rows, String sha256) {}

    static Manifest fixtureManifest(String tenant, long seq, byte[] payload) {
        var lines = parseCsvStrict(new String(payload, StandardCharsets.UTF_8));
        return new Manifest(tenant, seq, lines.size() - 1, sha256(payload));
    }

    static void setup(SqliteDb db) {
        db.execScript("""
            CREATE TABLE batch(tenant TEXT, seq INTEGER, digest TEXT, PRIMARY KEY(tenant, seq));
            CREATE TABLE ticket(tenant TEXT, term TEXT, id TEXT, rev INTEGER, team TEXT, PRIMARY KEY(tenant, term, id));
            CREATE TABLE config(tenant TEXT PRIMARY KEY, mode TEXT, generation INTEGER);
            INSERT INTO config VALUES ('east','manual',0), ('west','manual',0);
        """);
    }

    static Map<String, Integer> ingest(SqliteDb db, String scope, Manifest m, byte[] payload) {
        need(("east".equals(scope) || "west".equals(scope)) && scope.equals(m.tenant()), "scope");
        need(m.sequence() > 0, "sequence");
        String dg = sha256(payload);
        need(dg.equals(m.sha256()), "checksum");
        var rows = parseTable(payload, "tenant term ticket revision action team");
        need(rows.size() == m.rows(), "row count");
        Map<String, Integer> counts = new LinkedHashMap<>();
        db.exec("BEGIN IMMEDIATE");
        try {
            var existing = db.queryOne("SELECT digest FROM batch WHERE tenant=? AND seq=?", scope, m.sequence());
            if (existing.isPresent()) {
                need(dg.equals(existing.get()[0]), "changed batch");
                db.exec("COMMIT");
                return Map.of("replayed_batch", 1);
            }
            long last = (long) db.queryOne("SELECT coalesce(max(seq),0) FROM batch WHERE tenant=?", scope).orElseThrow()[0];
            need(m.sequence() == last + 1, "gap");
            for (var r : rows) {
                String tenant = r.get(0), term = r.get(1), ticket = r.get(2), revision = r.get(3), action = r.get(4), team = r.get(5);
                need(tenant.equals(scope), "foreign row");
                need(term.matches("[0-9]{4}[AB]") && ticket.matches("[0-9]{3}"), "identity");
                need(revision.matches("[1-9][0-9]{0,8}"), "revision");
                need(("delete".equals(action) && team.isEmpty()) ||
                     ("upsert".equals(action) && Set.of("registrar", "finance", "advising").contains(team)), "action");
                String val = team.isEmpty() ? null : team;
                long rev = Long.parseLong(revision);
                var old = db.queryOne("SELECT rev,team FROM ticket WHERE tenant=? AND term=? AND id=?", tenant, term, ticket);
                if (old.isPresent() && rev < (long) old.get()[0]) {
                    counts.merge("stale", 1, Integer::sum);
                    continue;
                }
                if (old.isPresent() && rev == (long) old.get()[0]) {
                    need(Objects.equals(old.get()[1], val), "revision conflict");
                    counts.merge("same_revision", 1, Integer::sum);
                    continue;
                }
                db.exec("INSERT INTO ticket VALUES (?,?,?,?,?) ON CONFLICT(tenant,term,id) DO UPDATE SET rev=excluded.rev,team=excluded.team",
                        tenant, term, ticket, rev, val);
                counts.merge("applied", 1, Integer::sum);
            }
            db.exec("INSERT INTO batch VALUES (?,?,?)", scope, m.sequence(), dg);
            db.exec("COMMIT");
            return counts;
        } catch (RuntimeException ex) {
            try { db.exec("ROLLBACK"); } catch (RuntimeException ignored) {}
            throw ex;
        }
    }

    static Object[] readTicket(SqliteDb db, String scope, String tenant, String term, String ticket) {
        need(("east".equals(scope) || "west".equals(scope)) && scope.equals(tenant), "scope");
        return db.queryOne("SELECT rev,team FROM ticket WHERE tenant=? AND term=? AND id=?", scope, term, ticket).orElse(null);
    }

    static void switchMode(SqliteDb db, String scope, long expected, String mode) {
        need("manual".equals(mode) || "shadow".equals(mode), "mode");
        int n = db.exec("UPDATE config SET mode=?,generation=generation+1 WHERE tenant=? AND generation=?", mode, scope, expected);
        need(n == 1, "stale change");
    }

    static String route(SqliteDb db, String tenant, String term, String ticket) {
        var mode = db.queryOne("SELECT mode FROM config WHERE tenant=?", tenant);
        need(mode.isPresent(), "scope");
        var row = readTicket(db, tenant, tenant, term, ticket);
        if (row == null || row[1] == null) return "unavailable";
        return "manual".equals(mode.get()[0]) ? "manual queue" : "shadow only";
    }

    record Frac(BigInteger n, BigInteger d) {
        static Frac of(long num, long den) {
            BigInteger nn = BigInteger.valueOf(num), dd = BigInteger.valueOf(den);
            if (dd.signum() < 0) { nn = nn.negate(); dd = dd.negate(); }
            BigInteger g = nn.abs().gcd(dd);
            return new Frac(nn.divide(g), dd.divide(g));
        }
        Frac sub(Frac o) {
            BigInteger nn = n.multiply(o.d).subtract(o.n.multiply(d));
            BigInteger dd = d.multiply(o.d);
            BigInteger g = nn.abs().gcd(dd);
            return new Frac(nn.divide(g), dd.divide(g));
        }
        int cmp(Frac o) { return n.multiply(o.d).compareTo(o.n.multiply(d)); }
        double pct() { return Math.round((n.doubleValue() / d.doubleValue()) * 10000.0) / 100.0; }
    }

    @SuppressWarnings("unchecked")
    static Map<String, Object> score(byte[] payload) {
        Map<String, long[]> cells = new LinkedHashMap<>();
        Set<String> req = Set.of("day:existing", "day:assisted", "night:existing", "night:assisted");
        for (var r : parseTable(payload, "shift arm eligible opened good unknown")) {
            String key = r.get(0) + ":" + r.get(1);
            need(req.contains(key) && !cells.containsKey(key), "cohort identity");
            for (int i = 2; i < 6; i++) need(r.get(i).matches("[0-9]{1,9}"), "counts");
            long n = Long.parseLong(r.get(2)), opened = Long.parseLong(r.get(3)), good = Long.parseLong(r.get(4)), unk = Long.parseLong(r.get(5));
            need(n > 0 && opened <= n && good + unk <= n && (!"existing".equals(r.get(1)) || opened == 0), "denominator");
            cells.put(key, new long[]{n, opened, good, unk});
        }
        need(cells.size() == 4, "missing cohort");
        for (String arm : List.of("existing", "assisted")) {
            long[] d = cells.get("day:" + arm), ni = cells.get("night:" + arm);
            cells.put("all:" + arm, new long[]{d[0] + ni[0], d[1] + ni[1], d[2] + ni[2], d[3] + ni[3]});
        }
        Map<String, Object> output = new LinkedHashMap<>();
        List<String> reasons = new ArrayList<>();
        for (String shift : List.of("day", "night", "all")) {
            long[] ex = cells.get(shift + ":existing"), as = cells.get(shift + ":assisted");
            Frac low = Frac.of(as[2], as[0]).sub(Frac.of(ex[2] + ex[3], ex[0]));
            Frac high = Frac.of(as[2] + as[3], as[0]).sub(Frac.of(ex[2], ex[0]));
            Frac thresh = Frac.of("all".equals(shift) ? 5 : -3, 100);
            if (high.cmp(thresh) < 0) reasons.add(shift + " fails even in the best case");
            else if (low.cmp(thresh) < 0) reasons.add(shift + " has unresolved outcomes spanning the threshold");
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("existing", List.of(ex[0], ex[1], ex[2], ex[3]));
            row.put("assisted", List.of(as[0], as[1], as[2], as[3]));
            row.put("reach_pct", Frac.of(as[1], as[0]).pct());
            row.put("delta_pp", List.of(low.pct(), high.pct()));
            output.put(shift, row);
        }
        Map<String, Object> res = new LinkedHashMap<>();
        res.put("recommendation", reasons.isEmpty() ? "REVIEW ONLY" : "HOLD");
        res.put("reasons", reasons);
        res.put("columns", List.of("eligible", "opened", "good", "unknown"));
        res.put("cohorts", output);
        return res;
    }

    static String dbState(SqliteDb db) {
        return Json.stringify(List.of(
            db.query("SELECT * FROM batch ORDER BY rowid"),
            db.query("SELECT * FROM ticket ORDER BY rowid"),
            db.query("SELECT * FROM config ORDER BY rowid")
        ), false, 0);
    }

    @SuppressWarnings("unchecked")
    public static void main(String[] args) throws Exception {
        Path data = Files.exists(Path.of("28-fde", "fixtures", "manifests.json"))
            ? Path.of("28-fde", "fixtures")
            : Path.of("..", "fixtures");
        var manifests = Json.asObj(Json.parse(Files.readString(data.resolve("manifests.json"))));
        var toM = new Object() {
            Manifest call(String name) {
                var o = Json.asObj(manifests.get(name));
                return new Manifest(Json.asStr(o.get("tenant")), Json.asLong(o.get("sequence")),
                                    Json.asLong(o.get("rows")), Json.asStr(o.get("sha256")));
            }
        };
        Manifest m1 = toM.call("east-1.csv"), mw = toM.call("west-1.csv"), m2 = toM.call("east-2.csv");
        byte[] east = Files.readAllBytes(data.resolve("east-1.csv"));
        byte[] west = Files.readAllBytes(data.resolve("west-1.csv"));
        byte[] second = Files.readAllBytes(data.resolve("east-2.csv"));
        byte[] cohort = Files.readAllBytes(data.resolve("cohorts.csv"));

        Path out = Files.createTempDirectory("java-fde-");
        try {
            Path dbPath = out.resolve("site.db");
            List<Map<String, Object>> events = new ArrayList<>();
            Map<String, Object> outcome;
            try (SqliteDb db = SqliteDb.open(dbPath.toString())) {
                setup(db);
                var reject = new Object() {
                    void call(String reason, Runnable fn) {
                        String before = dbState(db);
                        boolean caught = false;
                        try { fn.run(); } catch (Rejected r) {
                            check(reason.equals(r.getMessage()), "unexpected rejection: " + r.getMessage());
                            caught = true;
                        }
                        check(caught, "accepted invalid: " + reason);
                        check(before.equals(dbState(db)), "rejection mutated state");
                        events.add(Map.of("rejected", reason, "state_unchanged", true));
                    }
                };
                reject.call("gap", () -> ingest(db, "east", m2, second));
                reject.call("checksum", () -> ingest(db, "east", m1, Arrays.copyOf(east, east.length - 12)));
                reject.call("row count", () -> ingest(db, "east", new Manifest(m1.tenant(), m1.sequence(), 3, m1.sha256()), east));
                reject.call("scope", () -> ingest(db, "west", m1, east));
                check(Map.of("applied", 2).equals(ingest(db, "east", m1, east)), "east init");
                check(Map.of("applied", 2).equals(ingest(db, "west", mw, west)), "west init");
                reject.call("scope", () -> readTicket(db, "east", "west", "2026B", "007"));
                var wt = readTicket(db, "west", "west", "2026B", "007");
                check(wt != null && (long) wt[0] == 1L && "finance".equals(wt[1]), "wrong tenant");

                byte[] altered = new String(east, StandardCharsets.UTF_8).replace("registrar", "advising").getBytes(StandardCharsets.UTF_8);
                reject.call("changed batch", () -> ingest(db, "east", fixtureManifest("east", 1, altered), altered));
                for (var tc : List.of(
                        List.of("foreign row", "west,2026B,111,1,upsert,finance\n"),
                        List.of("revision conflict", "east,2026B,008,2,upsert,finance\n"),
                        List.of("action", "east,2026B,007,6,delete,finance\n"))) {
                    byte[] broken = (new String(second, StandardCharsets.UTF_8) + tc.get(1)).getBytes(StandardCharsets.UTF_8);
                    reject.call(tc.get(0), () -> ingest(db, "east", fixtureManifest("east", 2, broken), broken));
                }
                switchMode(db, "east", 0, "shadow");
                check("shadow only".equals(route(db, "east", "2026B", "008")), "shadow");
                var res = ingest(db, "east", m2, second);
                check(res.get("applied") == 2 && res.get("stale") == 1 && res.get("same_revision") == 1, "ordering");
                check(Map.of("replayed_batch", 1).equals(ingest(db, "east", m2, second)), "replay");

                String cStr = new String(cohort, StandardCharsets.UTF_8);
                String[] lines = cStr.split("\n", -1);
                byte[] shortC = String.join("\n", Arrays.copyOf(lines, lines.length - 2)).getBytes(StandardCharsets.UTF_8);
                reject.call("missing cohort", () -> score(shortC));
                reject.call("denominator", () -> score(cStr.replace("60,18,28,0", "60,18,28,55").getBytes(StandardCharsets.UTF_8)));
                check("REVIEW ONLY".equals(score(cStr.replace("60,18,28,0", "60,18,40,0").getBytes(StandardCharsets.UTF_8)).get("recommendation")), "review");
                var unc = score(cStr.replace("60,18,28,0", "60,18,28,12").getBytes(StandardCharsets.UTF_8));
                check(List.of("night has unresolved outcomes spanning the threshold").equals(unc.get("reasons")), "unclear");
                outcome = score(cohort);
                check(List.of("night fails even in the best case").equals(outcome.get("reasons")), "night fail");
                switchMode(db, "east", 1, "manual");
                reject.call("stale change", () -> switchMode(db, "east", 1, "shadow"));
            }
            try (SqliteDb ro = SqliteDb.openReadOnly("file:" + dbPath.toAbsolutePath())) {
                var et = readTicket(ro, "east", "east", "2026B", "007");
                check(et != null && (long) et[0] == 5L && et[1] == null, "deletion");
                var wt = readTicket(ro, "west", "west", "2026B", "007");
                check(wt != null && (long) wt[0] == 1L && "finance".equals(wt[1]), "west");
                check("unavailable".equals(route(ro, "east", "2026B", "007")), "unavailable");
                check("manual queue".equals(route(ro, "east", "2026B", "008")), "manual queue");
            }
            System.out.println("FDE exercise passed. Expected expansion decision: " + outcome.get("recommendation"));
            System.out.println("Rejected and verified unchanged: " + events.size());
            var cohorts = (Map<String, Object>) outcome.get("cohorts");
            for (var e : cohorts.entrySet()) {
                var row = (Map<String, Object>) e.getValue();
                System.out.println(e.getKey() + " reach % " + row.get("reach_pct") + " change in percentage points " + row.get("delta_pp"));
            }
        } finally {
            try (var walk = Files.walk(out)) {
                walk.sorted(Comparator.reverseOrder()).forEach(x -> { try { Files.deleteIfExists(x); } catch (IOException ignored) {} });
            }
        }
    }
}
