import labcommon.Json;
import labcommon.SqliteDb;

import java.io.IOException;
import java.nio.file.*;
import java.util.*;

public class Replay {
    static final class Ledger {
        private final String dbPath;

        Ledger(String dbPath) {
            this.dbPath = dbPath;
            try (SqliteDb db = SqliteDb.open(dbPath)) {
                db.execScript("""
                    CREATE TABLE inbox(event TEXT PRIMARY KEY, amount INTEGER NOT NULL);
                    CREATE TABLE credit(event TEXT, amount INTEGER NOT NULL);
                """);
            }
        }

        int apply(String payload) {
            Map<String, Object> e = Json.asObj(Json.parse(payload));
            String key = Json.asStr(e.get("event"));
            long amount = Json.asLong(e.get("amount"));
            try (SqliteDb db = SqliteDb.open(dbPath)) {
                db.exec("BEGIN IMMEDIATE");
                try {
                    int inserted = db.exec("INSERT INTO inbox VALUES(?,?) ON CONFLICT(event) DO NOTHING", key, amount);
                    if (inserted > 0) {
                        db.exec("INSERT INTO credit VALUES(?,?)", key, amount);
                    } else {
                        Object[] old = db.queryOne("SELECT amount FROM inbox WHERE event=?", key).orElseThrow();
                        if ((long) old[0] != amount) throw new IllegalArgumentException("conflicting payload");
                    }
                    db.exec("COMMIT");
                    System.out.println((inserted > 0 ? "committed " : "replay suppressed ") + key);
                    return inserted;
                } catch (RuntimeException ex) {
                    try { db.exec("ROLLBACK"); } catch (RuntimeException ignored) {}
                    throw ex;
                }
            }
        }

        List<Object[]> rows() {
            try (SqliteDb db = SqliteDb.open(dbPath)) {
                return db.query("SELECT event, amount FROM credit ORDER BY event");
            }
        }
    }

    static void require(boolean ok, String why) {
        if (!ok) throw new AssertionError(why);
    }

    static String makeEvent(String key, long amount) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("event", key);
        m.put("amount", amount);
        return Json.stringify(m, true, 0);
    }

    public static void main(String[] args) throws IOException {
        String mode = args.length > 0 ? args[0] : "ledger";
        Path outDir = null;
        for (int i = 1; i < args.length; i++) {
            if ("--out".equals(args[i]) && i + 1 < args.length) outDir = Path.of(args[++i]);
        }
        if (!"ledger".equals(mode)) {
            System.err.println("Mode '" + mode + "' requires external broker libraries; use python/replay.py.");
            System.exit(2);
        }
        Path folder = outDir != null ? outDir : Files.createTempDirectory("java-replay-");
        if (outDir != null) Files.createDirectories(outDir);
        try {
            Ledger db = new Ledger(folder.resolve("ledger.db").toString());
            require(db.apply(makeEvent("one", 5)) == 1, "first");
            require(db.apply(makeEvent("one", 5)) == 0, "retry");
            boolean rejected = false;
            try {
                db.apply(makeEvent("one", 9));
            } catch (IllegalArgumentException ex) {
                require("conflicting payload".equals(ex.getMessage()), "unexpected rejection");
                rejected = true;
            }
            require(rejected, "conflicting reuse accepted");
            List<Object[]> r = db.rows();
            require(r.size() == 1 && "one".equals(r.get(0)[0]) && (long) r.get(0)[1] == 5L, "wrong effects");
            System.out.println("Local ledger only. No broker contacted.");
        } finally {
            if (outDir == null) {
                try (var walk = Files.walk(folder)) {
                    walk.sorted(Comparator.reverseOrder()).forEach(p -> { try { Files.deleteIfExists(p); } catch (IOException ignored) {} });
                }
            }
        }
    }
}
