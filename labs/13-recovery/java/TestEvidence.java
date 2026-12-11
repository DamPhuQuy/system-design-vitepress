import labcommon.SqliteDb;

import java.io.IOException;
import java.nio.file.*;
import java.util.*;

public class TestEvidence {
    static void check(boolean ok, String msg) {
        if (!ok) throw new AssertionError(msg);
    }

    public static void main(String[] args) throws Exception {
        Path tmp = Files.createTempDirectory("java-rec-");
        try {
            // 1. Subprocess drill commits
            Path target = tmp.resolve("out");
            String javaBin = ProcessHandle.current().info().command().orElse("java");
            String cp = System.getProperty("java.class.path");
            Process p = new ProcessBuilder(javaBin, "--enable-native-access=ALL-UNNAMED", "-cp", cp, "RepairDrill", "--out", target.toString())
                .inheritIO().start();
            check(p.waitFor() == 0, "RepairDrill CLI failed");
            try (SqliteDb db = SqliteDb.open(target.resolve("recovery.sqlite").toString())) {
                check((long) db.queryOne("SELECT count(*) FROM repair_journal").orElseThrow()[0] == 1L, "journal count");
                check("Alice".equals(RepairDrill.rowState(db, "seat-1").get("owner")), "seat-1");
                check("Bob".equals(RepairDrill.rowState(db, "seat-2").get("owner")), "seat-2");
            }

            // 2. Missing source is not a delete
            Path p2 = tmp.resolve("t2.sqlite");
            RepairDrill.setup(p2);
            try (SqliteDb db = SqliteDb.open(p2.toString())) {
                db.exec("DELETE FROM business_events WHERE seat_id='seat-3'");
                boolean caught = false;
                try { RepairDrill.buildManifest(db, "partial"); } catch (IllegalArgumentException e) {
                    caught = e.getMessage().contains("missing source");
                }
                check(caught, "missing source");
                check("Dana".equals(RepairDrill.rowState(db, "seat-3").get("owner")), "seat-3");
            }

            // 3. Rehashed delete requires separate authority
            Path p3 = tmp.resolve("t3.sqlite");
            RepairDrill.setup(p3);
            try (SqliteDb db = SqliteDb.open(p3.toString())) {
                var m = RepairDrill.buildManifest(db, "edit");
                @SuppressWarnings("unchecked")
                var c0 = (Map<String, Object>) ((List<Object>) m.get("changes")).get(0);
                c0.put("after", null);
                c0.put("after_hash", RepairDrill.digest(null));
                RepairDrill.rehashManifest(m);
                boolean caught = false;
                try { RepairDrill.validateManifest(m); } catch (IllegalArgumentException e) {
                    caught = e.getMessage().contains("deletion");
                }
                check(caught, "rehashed delete");
            }

            // 4. Shared false history can pass
            Path p4 = tmp.resolve("t4.sqlite");
            RepairDrill.setup(p4);
            try (SqliteDb db = SqliteDb.open(p4.toString())) {
                Map<String, Object> wrong = Map.of(
                    "event_id", "evt-001", "seat_id", "seat-1", "revision", 7L, "owner", "Mallory", "status", "active");
                db.exec("UPDATE business_events SET owner=?, payload_hash=? WHERE event_id=?",
                    "Mallory", RepairDrill.digest(wrong), "evt-001");
                RepairDrill.applyManifest(db, RepairDrill.buildManifest(db, "shared-error"), false);
                for (var entry : RepairDrill.expectedRows(db).entrySet()) {
                    check(entry.getValue().equals(RepairDrill.rowState(db, entry.getKey())), "expected row");
                }
                check("Mallory".equals(RepairDrill.rowState(db, "seat-1").get("owner")), "Mallory");
            }

            // 5. Changed second key rolls back first write
            Path p5 = tmp.resolve("t5.sqlite");
            RepairDrill.setup(p5);
            try (SqliteDb db = SqliteDb.open(p5.toString())) {
                var m = RepairDrill.buildManifest(db, "drift");
                var before = RepairDrill.rowState(db, "seat-1");
                db.exec("INSERT INTO seats VALUES ('seat-2','NewOwner',5,'active')");
                boolean caught = false;
                try { RepairDrill.applyManifest(db, m, false); } catch (IllegalArgumentException e) {
                    caught = e.getMessage().contains("preimage changed");
                }
                check(caught, "drift accepted");
                check(before.equals(RepairDrill.rowState(db, "seat-1")), "seat-1 rollback");
                check("NewOwner".equals(RepairDrill.rowState(db, "seat-2").get("owner")), "seat-2");
                check((long) db.queryOne("SELECT count(*) FROM repair_journal").orElseThrow()[0] == 0L, "empty journal");
            }

            System.out.println("Ran 5 Java recovery evidence tests: OK");
        } finally {
            try (var walk = Files.walk(tmp)) {
                walk.sorted(Comparator.reverseOrder()).forEach(x -> { try { Files.deleteIfExists(x); } catch (IOException ignored) {} });
            }
        }
    }
}
