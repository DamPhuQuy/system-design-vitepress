import labcommon.Json;
import labcommon.SqliteDb;

import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.nio.file.attribute.PosixFilePermissions;
import java.security.MessageDigest;
import java.util.*;

public class RepairDrill {
    static String sha256Hex(byte[] bytes) {
        try {
            byte[] h = MessageDigest.getInstance("SHA-256").digest(bytes);
            StringBuilder sb = new StringBuilder(h.length * 2);
            for (byte b : h) sb.append(String.format("%02x", b));
            return sb.toString();
        } catch (Exception e) {
            throw new RuntimeException(e);
        }
    }

    public static String digest(Object value) {
        return sha256Hex(Json.stringify(value, true, 0).getBytes(StandardCharsets.UTF_8));
    }

    public static Map<String, Object> rowState(SqliteDb db, String key) {
        var opt = db.queryOne("SELECT owner, revision, status FROM seats WHERE seat_id=?", key);
        if (opt.isEmpty()) return null;
        Object[] r = opt.get();
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("owner", r[0]);
        m.put("revision", r[1]);
        m.put("status", r[2]);
        return m;
    }

    public static void record(SqliteDb db, String key, Map<String, Object> state) {
        if (state == null) {
            db.exec("DELETE FROM seats WHERE seat_id=?", key);
        } else {
            db.exec(
                "INSERT INTO seats(seat_id,owner,revision,status) VALUES(?,?,?,?) " +
                "ON CONFLICT(seat_id) DO UPDATE SET owner=excluded.owner, revision=excluded.revision,status=excluded.status",
                key, state.get("owner"), state.get("revision"), state.get("status"));
        }
    }

    public static void setup(Path path) {
        try (SqliteDb db = SqliteDb.open(path.toString())) {
            db.execScript("""
                PRAGMA foreign_keys=ON;
                CREATE TABLE seats(seat_id TEXT PRIMARY KEY, owner TEXT NOT NULL, revision INTEGER NOT NULL, status TEXT NOT NULL);
                CREATE TABLE business_events(event_id TEXT PRIMARY KEY, seat_id TEXT NOT NULL, revision INTEGER NOT NULL, owner TEXT NOT NULL, status TEXT NOT NULL, payload_hash TEXT NOT NULL);
                CREATE TABLE repair_journal(repair_id TEXT PRIMARY KEY, manifest_hash TEXT NOT NULL, committed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
                CREATE TABLE external_effects(effect_id TEXT PRIMARY KEY, kind TEXT NOT NULL, state TEXT NOT NULL);
                CREATE TABLE effect_reconciliation(repair_id TEXT NOT NULL, effect_id TEXT NOT NULL, disposition TEXT NOT NULL, PRIMARY KEY(repair_id,effect_id));
            """);
            Object[][] events = {
                {"evt-001", "seat-1", 7L, "Alice", "active"},
                {"evt-002", "seat-2", 4L, "Bob", "active"},
                {"evt-003", "seat-3", 9L, "Carol", "active"},
                {"evt-004", "seat-3", 11L, "Dana", "active"},
                {"evt-005", "seat-3", 12L, "Dana", "active"},
            };
            db.exec("BEGIN");
            for (Object[] e : events) {
                Map<String, Object> body = Map.of(
                    "event_id", e[0], "seat_id", e[1], "revision", e[2], "owner", e[3], "status", e[4]);
                db.exec("INSERT INTO business_events VALUES(?,?,?,?,?,?)", e[0], e[1], e[2], e[3], e[4], digest(body));
            }
            record(db, "seat-1", Map.of("owner", "Mallory", "revision", 7L, "status", "active"));
            record(db, "seat-3", Map.of("owner", "Dana", "revision", 12L, "status", "active"));
            db.exec("INSERT INTO external_effects VALUES('receipt-1','email','sent')");
            db.exec("COMMIT");
        }
    }

    public static Map<String, Map<String, Object>> expectedRows(SqliteDb db) {
        Map<String, Map<String, Object>> latest = new LinkedHashMap<>();
        for (Object[] r : db.query(
                "SELECT event_id,seat_id,revision,owner,status,payload_hash FROM business_events ORDER BY seat_id,revision,event_id")) {
            String eid = (String) r[0], sid = (String) r[1], owner = (String) r[3], status = (String) r[4], phash = (String) r[5];
            long rev = (long) r[2];
            Map<String, Object> body = Map.of("event_id", eid, "seat_id", sid, "revision", rev, "owner", owner, "status", status);
            if (!digest(body).equals(phash)) throw new IllegalArgumentException("event payload hash mismatch: " + eid);
            Map<String, Object> cur = new LinkedHashMap<>();
            cur.put("owner", owner);
            cur.put("revision", rev);
            cur.put("status", status);
            Map<String, Object> prior = latest.get(sid);
            if (prior != null && (long) prior.get("revision") == rev && !prior.equals(cur)) {
                throw new IllegalArgumentException("conflicting business history at " + sid);
            }
            if (prior == null || rev > (long) prior.get("revision")) latest.put(sid, cur);
        }
        return latest;
    }

    public static void rehashManifest(Map<String, Object> m) {
        Map<String, Object> body = new LinkedHashMap<>(m);
        body.remove("manifest_hash");
        m.put("manifest_hash", digest(body));
    }

    public static Map<String, Object> buildManifest(SqliteDb db, String repairId) {
        var expected = expectedRows(db);
        Set<String> keySet = new TreeSet<>(expected.keySet());
        for (Object[] r : db.query("SELECT seat_id FROM seats")) keySet.add((String) r[0]);
        List<Map<String, Object>> changes = new ArrayList<>();
        for (String key : keySet) {
            Map<String, Object> before = rowState(db, key);
            Map<String, Object> after = expected.get(key);
            if (before != null && after == null) {
                throw new IllegalArgumentException("missing source for existing row " + key + "; quarantine for review");
            }
            if (Objects.equals(before, after)) continue;
            if (before != null && after != null && (long) before.get("revision") > (long) after.get("revision")) {
                throw new IllegalArgumentException("refusing stale source for newer target row " + key);
            }
            Map<String, Object> ch = new LinkedHashMap<>();
            ch.put("key", key);
            ch.put("before", before);
            ch.put("before_hash", digest(before));
            ch.put("after", after);
            ch.put("after_hash", digest(after));
            ch.put("reason", "replay of verified business event history");
            changes.add(ch);
        }
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("repair_id", repairId);
        m.put("source", "business_events snapshot sha256");
        m.put("changes", changes);
        rehashManifest(m);
        return m;
    }

    @SuppressWarnings("unchecked")
    public static void validateManifest(Map<String, Object> m) {
        Map<String, Object> body = new LinkedHashMap<>(m);
        body.remove("manifest_hash");
        if (!Objects.equals(digest(body), m.get("manifest_hash"))) {
            throw new IllegalArgumentException("manifest hash mismatch");
        }
        for (Object item : (List<Object>) m.get("changes")) {
            Map<String, Object> c = (Map<String, Object>) item;
            if (c.get("after") == null) throw new IllegalArgumentException("deletion requires separate evidence and approval");
            if (!Objects.equals(digest(c.get("before")), c.get("before_hash"))) throw new IllegalArgumentException("preimage hash mismatch");
            if (!Objects.equals(digest(c.get("after")), c.get("after_hash"))) throw new IllegalArgumentException("postimage hash mismatch");
        }
    }

    @SuppressWarnings("unchecked")
    public static String applyManifest(SqliteDb db, Map<String, Object> m, boolean failBeforeCommit) {
        validateManifest(m);
        String repairId = (String) m.get("repair_id");
        String mHash = (String) m.get("manifest_hash");
        var prior = db.queryOne("SELECT manifest_hash FROM repair_journal WHERE repair_id=?", repairId);
        if (prior.isPresent()) {
            if (!Objects.equals(prior.get()[0], mHash)) throw new IllegalArgumentException("repair ID already used for another manifest");
            return "already-committed";
        }
        db.exec("BEGIN IMMEDIATE");
        try {
            for (Object item : (List<Object>) m.get("changes")) {
                Map<String, Object> c = (Map<String, Object>) item;
                String key = (String) c.get("key");
                Map<String, Object> current = rowState(db, key);
                if (!Objects.equals(current, c.get("before")) || !Objects.equals(digest(current), c.get("before_hash"))) {
                    throw new IllegalArgumentException("preimage changed since review: " + key);
                }
                record(db, key, (Map<String, Object>) c.get("after"));
            }
            if (failBeforeCommit) throw new RuntimeException("simulated process failure before commit");
            db.exec("INSERT INTO repair_journal(repair_id,manifest_hash) VALUES(?,?)", repairId, mHash);
            db.exec("COMMIT");
            return "committed";
        } catch (RuntimeException ex) {
            try { db.exec("ROLLBACK"); } catch (RuntimeException ignored) {}
            throw ex;
        }
    }

    static void writeJson(Path p, Object v) throws Exception {
        Files.writeString(p, Json.stringify(v, true, 2) + "\n", StandardCharsets.UTF_8);
        Files.setPosixFilePermissions(p, PosixFilePermissions.fromString("r--r--r--"));
    }

    static void require(boolean ok, String msg) {
        if (!ok) throw new AssertionError(msg);
    }

    @SuppressWarnings("unchecked")
    public static void run(Path out) throws Exception {
        if (Files.exists(out)) {
            try (var s = Files.list(out)) {
                if (s.findAny().isPresent()) throw new RuntimeException("output directory is not empty");
            }
        }
        Files.createDirectories(out);
        Path dbpath = out.resolve("recovery.sqlite");
        setup(dbpath);
        try (SqliteDb db = SqliteDb.open(dbpath.toString())) {
            db.execScript("PRAGMA wal_checkpoint(FULL)");
        }
        Path sourcePath = out.resolve("evidence.sqlite");
        byte[] rawDb = Files.readAllBytes(dbpath);
        Files.write(sourcePath, rawDb);
        Files.setPosixFilePermissions(sourcePath, PosixFilePermissions.fromString("r--r--r--"));
        String sourceHash = sha256Hex(rawDb);

        try (SqliteDb db = SqliteDb.open(dbpath.toString())) {
            var b1 = rowState(db, "seat-1");
            var b2 = rowState(db, "seat-2");
            var b3 = rowState(db, "seat-3");
            var manifest = buildManifest(db, "repair-2026-001");
            manifest.put("source_file_sha256", sourceHash);
            rehashManifest(manifest);
            writeJson(out.resolve("repair-manifest.json"), manifest);

            Map<String, Object> tampered = Json.asObj(Json.parse(Json.stringify(manifest, true, 0)));
            ((Map<String, Object>) ((Map<String, Object>) ((List<Object>) tampered.get("changes")).get(0)).get("after")).put("owner", "Mallory");
            boolean caught = false;
            try { validateManifest(tampered); } catch (IllegalArgumentException e) {
                caught = e.getMessage().contains("hash mismatch");
            }
            require(caught, "tampered accepted");

            String drift = (String) ((Map<String, Object>) ((List<Object>) manifest.get("changes")).get(0)).get("key");
            Map<String, Object> driftState = rowState(db, drift);
            db.exec("BEGIN");
            record(db, drift, Map.of("owner", "ConcurrentEdit", "revision", driftState.get("revision"), "status", driftState.get("status")));
            db.exec("COMMIT");
            caught = false;
            try { applyManifest(db, manifest, false); } catch (IllegalArgumentException e) {
                caught = e.getMessage().contains("preimage changed");
            }
            require(caught, "drift accepted");
            require(Objects.equals(rowState(db, "seat-2"), b2), "seat-2 changed");

            db.exec("BEGIN");
            record(db, drift, driftState);
            db.exec("COMMIT");
            manifest = buildManifest(db, "repair-2026-002");
            manifest.put("source_file_sha256", sourceHash);
            rehashManifest(manifest);
            writeJson(out.resolve("repair-manifest-approved.json"), manifest);

            caught = false;
            try { applyManifest(db, manifest, true); } catch (RuntimeException e) {
                caught = e.getMessage().contains("simulated process failure");
            }
            require(caught, "pre-commit fail missed");
            require(Objects.equals(rowState(db, "seat-1"), b1) && Objects.equals(rowState(db, "seat-2"), b2), "rollback failed");
            require("committed".equals(applyManifest(db, manifest, false)), "commit failed");
            var a1 = rowState(db, "seat-1");
            var a2 = rowState(db, "seat-2");
            var a3 = rowState(db, "seat-3");
            require("already-committed".equals(applyManifest(db, manifest, false)), "replay failed");
            require(Objects.equals(rowState(db, "seat-1"), a1) && Objects.equals(rowState(db, "seat-2"), a2) && Objects.equals(rowState(db, "seat-3"), a3), "replay mutated");

            require(sha256Hex(Files.readAllBytes(sourcePath)).equals(sourceHash), "evidence mutated");
            Map<String, Map<String, Object>> expected;
            try (SqliteDb ro = SqliteDb.openReadOnly("file:" + sourcePath.toAbsolutePath())) {
                expected = expectedRows(ro);
            }
            Map<String, Map<String, Object>> actual = new LinkedHashMap<>();
            for (Object[] r : db.query("SELECT seat_id,owner,revision,status FROM seats")) {
                actual.put((String) r[0], Map.of("owner", r[1], "revision", r[2], "status", r[3]));
            }
            require(actual.equals(expected), "actual != expected");
            require(Objects.equals(a3, b3), "seat-3 mutated");
            require("sent".equals(db.queryOne("SELECT state FROM external_effects WHERE effect_id='receipt-1'").orElseThrow()[0]), "external effect");
            require((long) db.queryOne("SELECT COUNT(*) FROM effect_reconciliation").orElseThrow()[0] == 0L, "reconciliation");

            List<String> keys = new ArrayList<>();
            for (Object item : (List<Object>) manifest.get("changes")) keys.add((String) ((Map<String, Object>) item).get("key"));
            Map<String, Object> report = new LinkedHashMap<>();
            report.put("repair_id", manifest.get("repair_id"));
            report.put("source_evidence_sha256", sourceHash);
            report.put("manifest_sha256", manifest.get("manifest_hash"));
            report.put("changed_keys", keys);
            report.put("preserved_newer_key", "seat-3");
            report.put("external_effects_replayed", false);
            writeJson(out.resolve("repair-result.json"), report);
            System.out.println("PASS: selective repair, rollback, replay, and validation; evidence: " + out);
            System.out.println("changed=" + String.join(",", keys) + "; preserved=seat-3; external effects replayed=0");
        }
    }

    public static void main(String[] args) throws Exception {
        Path out = Path.of("recovery-drill-output");
        for (int i = 0; i < args.length; i++) {
            if ("--out".equals(args[i]) && i + 1 < args.length) out = Path.of(args[++i]);
        }
        run(out);
    }
}
