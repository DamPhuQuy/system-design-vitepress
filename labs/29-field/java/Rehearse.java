import labcommon.Json;
import labcommon.SqliteDb;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicLong;

public class Rehearse {
    private static final HttpClient CLIENT = HttpClient.newHttpClient();

    record Resp(int status, Object body) {}

    static void check(boolean ok, String msg) {
        if (!ok) throw new AssertionError(msg);
    }

    static Resp req(int port, Map<String, String> tokens, String site, Object body, String actor, String route) {
        String act = actor == null ? site : actor;
        String rt = route == null ? "slots" : route;
        HttpRequest.Builder b = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/" + site + "/" + rt))
            .header("Authorization", "Bearer " + tokens.get(act))
            .header("Content-Type", "application/json");
        if (body == null) {
            b.GET();
        } else {
            String raw = body instanceof String s ? s : Json.stringify(body, false, 0);
            b.POST(HttpRequest.BodyPublishers.ofString(raw, StandardCharsets.UTF_8));
        }
        try {
            HttpResponse<String> r = CLIENT.send(b.build(), HttpResponse.BodyHandlers.ofString());
            return new Resp(r.statusCode(), "metrics".equals(rt) ? r.body() : Json.parse(r.body()));
        } catch (Exception e) {
            return new Resp(0, "unknown");
        }
    }

    static void backup(String srcPath, String dstPath) {
        try (SqliteDb src = SqliteDb.open(srcPath); SqliteDb dst = SqliteDb.open(dstPath)) {
            src.backupTo(dst);
            check("ok".equals(dst.queryOne("PRAGMA integrity_check").orElseThrow()[0]), "backup integrity");
        }
    }

    static long obsCount(String path) {
        try (SqliteDb db = SqliteDb.open(path)) {
            return (long) db.queryOne("SELECT COUNT(*) FROM observation").orElseThrow()[0];
        }
    }

    static Map<String, Object> transportTrial(Path root) throws Exception {
        String db = root.resolve("transport.db").toString();
        String queue = root.resolve("edge.db").toString();
        Service.createDb(db, 0);
        AtomicLong now = new AtomicLong(5);
        var tokens = Service.credentials();
        Map<String, Object> item = Map.of("slot", 0L, "revision", "v1", "flag", 1L);

        try (SqliteDb edge = SqliteDb.open(queue)) {
            edge.execScript("CREATE TABLE pending(slot INTEGER PRIMARY KEY,payload TEXT)");
            edge.exec("INSERT INTO pending VALUES(0,?)", Json.stringify(item, true, 0));
        }
        try (Service s1 = new Service(db, tokens, now::get, (s, slot) -> true, 0)) {
            check(req(s1.port(), tokens, "A", item, null, null).status() == 0, "expected drop");
        }
        now.set(250);
        List<Integer> race = new ArrayList<>();
        Object original;
        String restored = root.resolve("restored.db").toString();
        try (Service s2 = new Service(db, tokens, now::get, null, 0)) {
            int port = s2.port();
            try (SqliteDb edge = SqliteDb.open(queue)) {
                Object saved = Json.parse((String) edge.queryOne("SELECT payload FROM pending").orElseThrow()[0]);
                var rr = req(port, tokens, "A", saved, null, null);
                check(rr.status() == 200 && "duplicate".equals(rr.body()), "retry");
                edge.exec("DELETE FROM pending WHERE slot=0");
            }
            check("timely".equals(Json.asObj(Json.asArr(req(port, tokens, "A", null, null, null).body()).get(0)).get("state")), "timely");
            check(req(port, tokens, "B", null, "A", null).status() == 403, "tenant read");
            check(req(port, tokens, "B", item, "A", null).status() == 403, "tenant write");
            check(req(port, tokens, "B", null, "A", "metrics").status() == 403, "tenant metrics");
            check(req(port, tokens, "A", "{\"flag\":0,\"flag\":1,\"revision\":\"v1\",\"slot\":1}", null, null).status() == 400, "dup JSON");
            check(req(port, tokens, "A", Map.of("slot", 3L, "revision", "v1", "flag", 1L), null, null).status() == 422, "future slot");
            check(req(port, tokens, "B", Map.of("slot", 0L, "revision", "v1", "flag", 0L), null, null).status() == 201, "site B");
            check(Json.asObj(Json.asArr(req(port, tokens, "B", null, null, null).body()).get(0)).get("suggestion") == null, "late sug");

            CyclicBarrier bar = new CyclicBarrier(2);
            try (ExecutorService pool = Executors.newFixedThreadPool(2)) {
                Future<Integer> f0 = pool.submit(() -> { bar.await(); return req(port, tokens, "A", Map.of("slot", 1L, "revision", "v1", "flag", 0L), null, null).status(); });
                Future<Integer> f1 = pool.submit(() -> { bar.await(); return req(port, tokens, "A", Map.of("slot", 1L, "revision", "v1", "flag", 1L), null, null).status(); });
                race.add(f0.get());
                race.add(f1.get());
            }
            Collections.sort(race);
            check(race.equals(List.of(201, 409)), "race");

            original = req(port, tokens, "A", null, null, null).body();
            var origArr = Json.asArr(original);
            check("late".equals(Json.asObj(origArr.get(1)).get("state")) &&
                  "pending".equals(Json.asObj(origArr.get(2)).get("state")), "boundaries");
            backup(db, restored);
            check(req(port, tokens, "A", Map.of("slot", 2L, "revision", "v1", "flag", 1L), null, null).status() == 201, "post-backup");
        }
        check(obsCount(db) == 4, "source count");
        check(obsCount(restored) == 3, "restored count");
        try (Service s3 = new Service(restored, tokens, now::get, null, 0)) {
            Object got = req(s3.port(), tokens, "A", null, null, null).body();
            check(Objects.equals(got, original), "restored view");
            check("pending".equals(Json.asObj(Json.asArr(got).get(2)).get("state")), "missing post-backup");
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("lost_reply", "retried after reopen");
        out.put("race", race);
        out.put("source_rows", 4);
        out.put("restored_rows", 3);
        out.put("release", "hold until post-backup write reconciled");
        return out;
    }

    static Map<String, Object> pilot(Path root, String mode) throws Exception {
        String db = root.resolve(mode + ".db").toString();
        Service.createDb(db, 0);
        var tokens = Service.credentials();
        AtomicLong now = new AtomicLong(0);
        record Ev(long visible, String site, long slot, long flag, String rev) {}
        List<Ev> events = new ArrayList<>();
        for (String site : List.of("A", "B")) {
            for (long i = 0; i < 100; i++) {
                boolean shifted = "B".equals(site) && "drift".equals(mode);
                long flag = (i % 10 == (shifted ? 1 : 0)) ? 1 : 0;
                long due = i * 120;
                long visible = due + 10;
                if ("link".equals(mode) && "B".equals(site)) {
                    if (i >= 30 && i < 35) continue;
                    if (i >= 10 && i < 30) visible = 3610;
                }
                events.add(new Ev(visible, site, i, flag, shifted ? "v2" : "v1"));
            }
        }
        events.sort(Comparator.comparingLong(Ev::visible).thenComparing(Ev::site).thenComparingLong(Ev::slot));
        Map<String, Object> report = new LinkedHashMap<>();
        try (Service srv = new Service(db, tokens, now::get, null, 0)) {
            int port = srv.port();
            for (Ev e : events) {
                now.set(e.visible());
                var ev = Map.of("slot", e.slot(), "flag", e.flag(), "revision", e.rev());
                check(req(port, tokens, e.site(), ev, null, null).status() == 201, "first delivery");
                if (e.slot() % 5 == 0) check(req(port, tokens, e.site(), ev, null, null).status() == 200, "dup");
            }
            now.set(12100);
            for (String site : List.of("A", "B")) {
                var resp = req(port, tokens, site, null, null, null);
                var rows = Json.asArr(resp.body());
                check(resp.status() == 200 && rows.size() == 100, "roster");
                int timely = 0, late = 0, missing = 0, flags = 0, trueFlags = 0;
                for (Object rr : rows) {
                    var r = Json.asObj(rr);
                    switch (Json.asStr(r.get("state"))) {
                        case "timely" -> timely++;
                        case "late" -> late++;
                        case "missing" -> missing++;
                    }
                    Object sug = r.get("suggestion");
                    if (sug != null && Json.asLong(sug) == 1L) {
                        flags++;
                        if (Json.asLong(r.get("slot")) % 10 == 0) trueFlags++;
                    }
                }
                var mr = req(port, tokens, site, null, null, "metrics");
                check(mr.status() == 200, "metrics");
                String mTxt = (String) mr.body();
                for (var entry : Map.of("timely", timely, "late", late, "missing", missing).entrySet()) {
                    check(mTxt.contains("field_slots{site=\"" + site + "\",state=\"" + entry.getKey() + "\"} " + entry.getValue()), "metric");
                }
                boolean hold = timely < 95 || trueFlags < 9;
                if (hold) {
                    try (SqliteDb c = SqliteDb.open(db)) {
                        c.exec("UPDATE policy SET enabled=0 WHERE site=?", site);
                    }
                    for (Object rr : Json.asArr(req(port, tokens, site, null, null, null).body())) {
                        check(Json.asObj(rr).get("suggestion") == null, "containment");
                    }
                }
                Map<String, Object> sr = new LinkedHashMap<>();
                sr.put("timely", timely); sr.put("late", late); sr.put("missing", missing);
                sr.put("flags", flags); sr.put("correct_flags", trueFlags); sr.put("issues", 10);
                sr.put("decision", hold ? "manual fallback" : "continue shadow only");
                report.put(site, sr);
            }
            check(Json.asLong(Json.asObj(Json.asArr(req(port, tokens, "A", null, null, null).body()).get(0)).get("suggestion")) == 1L, "site A");
        }
        @SuppressWarnings("unchecked")
        var b = (Map<String, Object>) report.get("B");
        var exp = Map.of(
            "normal", List.of(100, 0, 0, 10),
            "link", List.of(75, 20, 5, 7),
            "drift", List.of(100, 0, 0, 0)
        ).get(mode);
        check(List.of(b.get("timely"), b.get("late"), b.get("missing"), b.get("correct_flags")).equals(exp), "pilot");
        return report;
    }

    public static void main(String[] args) throws Exception {
        Path tmp = Files.createTempDirectory("java-field-");
        try {
            Map<String, Object> evidence = new LinkedHashMap<>();
            evidence.put("scope", "Synthetic clocks and labels. Real loopback HTTP and local SQLite.");
            evidence.put("transport", transportTrial(tmp));
            evidence.put("normal", pilot(tmp, "normal"));
            evidence.put("link", pilot(tmp, "link"));
            evidence.put("drift", pilot(tmp, "drift"));
            System.out.println(Json.stringify(evidence, true, 2));
        } finally {
            try (var walk = Files.walk(tmp)) {
                walk.sorted(Comparator.reverseOrder()).forEach(x -> { try { Files.deleteIfExists(x); } catch (IOException ignored) {} });
            }
        }
    }
}
