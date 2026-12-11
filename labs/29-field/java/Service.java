import labcommon.Json;
import labcommon.SqliteDb;

import java.io.*;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.*;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.BiPredicate;
import java.util.function.LongSupplier;

public class Service implements AutoCloseable {
    private final ServerSocket serverSocket;
    private final ExecutorService pool = Executors.newCachedThreadPool();
    private volatile boolean running = true;
    private final String dbPath;
    private final Map<String, String> tokens;
    private final LongSupplier clock;
    private final BiPredicate<String, Long> dropAfterCommit;

    public Service(String dbPath, Map<String, String> tokens, LongSupplier clock, BiPredicate<String, Long> dropAfterCommit, int port) throws IOException {
        this.dbPath = dbPath;
        this.tokens = tokens;
        this.clock = clock;
        this.dropAfterCommit = dropAfterCommit;
        this.serverSocket = new ServerSocket(port, 64, InetAddress.getByName("127.0.0.1"));
        pool.submit(this::acceptLoop);
    }

    public int port() { return serverSocket.getLocalPort(); }

    private void acceptLoop() {
        while (running) {
            try {
                Socket s = serverSocket.accept();
                pool.submit(() -> handle(s));
            } catch (IOException ignored) {
                if (!running) break;
            }
        }
    }

    private static String statusText(int code) {
        return switch (code) {
            case 200 -> "OK"; case 201 -> "Created"; case 400 -> "Bad Request";
            case 403 -> "Forbidden"; case 404 -> "Not Found"; case 409 -> "Conflict";
            case 413 -> "Payload Too Large"; case 415 -> "Unsupported Media Type";
            case 422 -> "Unprocessable Content"; case 503 -> "Service Unavailable";
            default -> "OK";
        };
    }

    private static void sendReply(OutputStream out, int status, String contentType, byte[] body) throws IOException {
        String head = "HTTP/1.1 " + status + " " + statusText(status) + "\r\n" +
            "Content-Type: " + contentType + "\r\n" +
            "Cache-Control: no-store\r\n" +
            "Content-Length: " + body.length + "\r\n" +
            "Connection: close\r\n\r\n";
        out.write(head.getBytes(StandardCharsets.US_ASCII));
        out.write(body);
        out.flush();
    }

    private void handle(Socket sock) {
        try (sock) {
            sock.setSoTimeout(4000);
            InputStream in = sock.getInputStream();
            OutputStream out = sock.getOutputStream();

            ByteArrayOutputStream headerBuf = new ByteArrayOutputStream();
            int state = 0;
            while (state < 4) {
                int b = in.read();
                if (b < 0) return;
                headerBuf.write(b);
                if (headerBuf.size() > 65536) return;
                if ((state == 0 && b == '\r') || (state == 1 && b == '\n') || (state == 2 && b == '\r') || (state == 3 && b == '\n')) state++;
                else state = (b == '\r') ? 1 : 0;
            }
            String headerText = headerBuf.toString(StandardCharsets.ISO_8859_1);
            String[] lines = headerText.split("\r\n");
            String[] reqParts = lines[0].split(" ");
            String method = reqParts[0], reqPath = reqParts[1];
            Map<String, List<String>> hdrs = new LinkedHashMap<>();
            for (int i = 1; i < lines.length; i++) {
                if (lines[i].isEmpty()) continue;
                int colon = lines[i].indexOf(':');
                if (colon > 0) {
                    String k = lines[i].substring(0, colon).toLowerCase(Locale.ROOT);
                    String v = lines[i].substring(colon + 1).trim();
                    hdrs.computeIfAbsent(k, __ -> new ArrayList<>()).add(v);
                }
            }

            String[] parts = reqPath.split("/", -1);
            if (parts.length != 3 || !tokens.containsKey(parts[1])) {
                sendReply(out, 404, "application/json", "\"route\"".getBytes(StandardCharsets.UTF_8));
                return;
            }
            String site = parts[1], route = parts[2];
            List<String> auth = hdrs.getOrDefault("authorization", List.of());
            if (auth.size() != 1 || !MessageDigest.isEqual(auth.get(0).getBytes(StandardCharsets.UTF_8),
                    ("Bearer " + tokens.get(site)).getBytes(StandardCharsets.UTF_8))) {
                sendReply(out, 403, "application/json", "\"denied\"".getBytes(StandardCharsets.UTF_8));
                return;
            }
            if ("GET".equals(method) && "slots".equals(route)) {
                byte[] b = Json.stringify(view(dbPath, site, clock.getAsLong()), false, 0).getBytes(StandardCharsets.UTF_8);
                sendReply(out, 200, "application/json", b);
                return;
            }
            if ("GET".equals(method) && "metrics".equals(route)) {
                byte[] b = metrics(dbPath, site, clock.getAsLong()).getBytes(StandardCharsets.UTF_8);
                sendReply(out, 200, "text/plain; version=0.0.4; charset=utf-8", b);
                return;
            }
            if (!"POST".equals(method) || !"slots".equals(route)) {
                sendReply(out, 404, "application/json", "\"route\"".getBytes(StandardCharsets.UTF_8));
                return;
            }
            List<String> cls = hdrs.getOrDefault("content-length", List.of());
            if (cls.size() != 1 || hdrs.containsKey("transfer-encoding") || !cls.get(0).matches("\\d+")) {
                sendReply(out, 400, "application/json", "\"framing\"".getBytes(StandardCharsets.UTF_8));
                return;
            }
            int size = Integer.parseInt(cls.get(0));
            if (size < 1 || size > 1024) {
                sendReply(out, 413, "application/json", "\"size\"".getBytes(StandardCharsets.UTF_8));
                return;
            }
            List<String> cts = hdrs.getOrDefault("content-type", List.of());
            if (cts.isEmpty() || !cts.get(0).toLowerCase(Locale.ROOT).startsWith("application/json")) {
                sendReply(out, 415, "application/json", "\"type\"".getBytes(StandardCharsets.UTF_8));
                return;
            }
            byte[] raw = in.readNBytes(size);
            if (raw.length != size) {
                sendReply(out, 400, "application/json", "\"incomplete\"".getBytes(StandardCharsets.UTF_8));
                return;
            }
            try {
                Object obj = Json.parseUnique(new String(raw, StandardCharsets.UTF_8));
                var res = accept(dbPath, site, obj, clock);
                int status = (int) res[0];
                String msg = (String) res[1];
                if (status == 201 && dropAfterCommit != null && dropAfterCommit.test(site, Json.asLong(Json.asObj(obj).get("slot")))) {
                    // Close socket immediately without sending HTTP response!
                    return;
                }
                sendReply(out, status, "application/json", Json.stringify(msg, false, 0).getBytes(StandardCharsets.UTF_8));
            } catch (SqliteDb.SqlException ex) {
                sendReply(out, 503, "application/json", "\"storage unavailable\"".getBytes(StandardCharsets.UTF_8));
            } catch (Exception ex) {
                sendReply(out, 400, "application/json", "\"invalid input\"".getBytes(StandardCharsets.UTF_8));
            }
        } catch (IOException ignored) {
        }
    }

    @Override
    public void close() throws IOException {
        running = false;
        serverSocket.close();
        pool.shutdownNow();
    }

    public static void createDb(String path, long start) {
        try (SqliteDb db = SqliteDb.open(path)) {
            db.execScript("""
                CREATE TABLE schedule(site TEXT, slot INTEGER, due INTEGER, PRIMARY KEY(site,slot));
                CREATE TABLE observation(site TEXT, slot INTEGER, flag INTEGER NOT NULL,
                    revision TEXT NOT NULL, visible INTEGER NOT NULL,
                    PRIMARY KEY(site,slot), FOREIGN KEY(site,slot) REFERENCES schedule);
                CREATE TABLE policy(site TEXT PRIMARY KEY, enabled INTEGER NOT NULL);
            """);
            db.exec("BEGIN");
            for (String s : List.of("A", "B")) {
                for (long i = 0; i < 100; i++) db.exec("INSERT INTO schedule VALUES(?,?,?)", s, i, start + i * 120);
            }
            db.exec("INSERT INTO policy VALUES('A',1),('B',1)");
            db.exec("COMMIT");
        }
    }

    static Object[] accept(String dbPath, String site, Object payload, LongSupplier clock) {
        if (!(payload instanceof Map<?, ?> rawMap)) return new Object[]{400, "schema"};
        if (!rawMap.keySet().equals(Set.of("slot", "flag", "revision"))) return new Object[]{400, "schema"};
        Object sObj = rawMap.get("slot"), fObj = rawMap.get("flag"), rObj = rawMap.get("revision");
        if (!(sObj instanceof Long slot) || !(fObj instanceof Long flag) || !(rObj instanceof String rev)) {
            return new Object[]{400, "schema"};
        }
        if (slot < 0 || slot >= 100 || (flag != 0 && flag != 1) || (!"v1".equals(rev) && !"v2".equals(rev))) {
            return new Object[]{400, "schema"};
        }
        try (SqliteDb db = SqliteDb.open(dbPath)) {
            db.busyTimeout(3000);
            db.execScript("PRAGMA foreign_keys=ON");
            db.exec("BEGIN IMMEDIATE");
            try {
                var due = db.queryOne("SELECT due FROM schedule WHERE site=? AND slot=?", site, slot);
                long now = clock.getAsLong();
                if (due.isEmpty() || (long) due.get()[0] > now) {
                    db.exec("ROLLBACK");
                    return new Object[]{422, "outside schedule"};
                }
                var prev = db.queryOne("SELECT flag,revision FROM observation WHERE site=? AND slot=?", site, slot);
                if (prev.isPresent()) {
                    db.exec("COMMIT");
                    boolean same = (long) prev.get()[0] == flag && rev.equals(prev.get()[1]);
                    return new Object[]{same ? 200 : 409, same ? "duplicate" : "conflict"};
                }
                db.exec("INSERT INTO observation VALUES(?,?,?,?,?)", site, slot, flag, rev, now);
                db.exec("COMMIT");
                return new Object[]{201, "recorded"};
            } catch (RuntimeException ex) {
                try { db.exec("ROLLBACK"); } catch (RuntimeException ignored) {}
                throw ex;
            }
        }
    }

    public static List<Map<String, Object>> view(String dbPath, String site, long now) {
        try (SqliteDb db = SqliteDb.open(dbPath)) {
            var rows = db.query(
                "SELECT s.slot,s.due,o.visible,o.flag,p.enabled FROM schedule s " +
                "JOIN policy p ON p.site=s.site " +
                "LEFT JOIN observation o ON o.site=s.site AND o.slot=s.slot " +
                "WHERE s.site=? AND s.due<=? ORDER BY s.slot", site, now);
            List<Map<String, Object>> out = new ArrayList<>();
            for (Object[] r : rows) {
                long slot = (long) r[0], due = (long) r[1], enabled = (long) r[4];
                String state;
                if (r[2] == null) state = (now <= due + 60) ? "pending" : "missing";
                else state = ((long) r[2] > due + 60) ? "late" : "timely";
                Map<String, Object> item = new LinkedHashMap<>();
                item.put("slot", slot);
                item.put("due", due);
                item.put("state", state);
                item.put("suggestion", ("timely".equals(state) && enabled != 0) ? r[3] : null);
                out.add(item);
            }
            return out;
        }
    }

    public static String metrics(String dbPath, String site, long now) {
        var rows = view(dbPath, site, now);
        StringBuilder sb = new StringBuilder();
        sb.append("# HELP field_slots Scheduled slots past their deadline by receipt state.\n# TYPE field_slots gauge\n");
        for (String st : List.of("timely", "late", "missing")) {
            long cnt = rows.stream().filter(r -> (long) r.get("due") + 60 < now && st.equals(r.get("state"))).count();
            sb.append("field_slots{site=\"").append(site).append("\",state=\"").append(st).append("\"} ").append(cnt).append("\n");
        }
        return sb.toString();
    }

    public static Map<String, String> credentials() {
        SecureRandom rng = new SecureRandom();
        Map<String, String> m = new LinkedHashMap<>();
        for (String site : List.of("A", "B")) {
            byte[] b = new byte[24];
            rng.nextBytes(b);
            StringBuilder sb = new StringBuilder();
            for (byte x : b) sb.append(String.format("%02x", x));
            m.put(site, sb.toString());
        }
        return m;
    }

    public static void main(String[] args) throws Exception {
        if (args.length < 1) { System.err.println("usage: Service <dir> [--init] [--port N]"); System.exit(1); }
        Path root = Path.of(args[0]);
        int port = 0;
        boolean init = false;
        for (int i = 1; i < args.length; i++) {
            if ("--init".equals(args[i])) init = true;
            else if ("--port".equals(args[i])) port = Integer.parseInt(args[++i]);
        }
        Path db = root.resolve("site.db");
        if (init) {
            Files.createDirectories(root);
            createDb(db.toString(), System.currentTimeMillis() / 1000);
            for (var e : credentials().entrySet()) {
                Files.writeString(root.resolve(e.getKey() + ".header"), "Authorization: Bearer " + e.getValue() + "\n");
            }
        }
        Map<String, String> tokens = new LinkedHashMap<>();
        for (String s : List.of("A", "B")) {
            String[] toks = Files.readString(root.resolve(s + ".header")).trim().split("\\s+");
            tokens.put(s, toks[toks.length - 1]);
        }
        try (Service srv = new Service(db.toString(), tokens, () -> System.currentTimeMillis() / 1000, null, port)) {
            System.out.println("Listening at http://127.0.0.1:" + srv.port());
            Thread.currentThread().join();
        }
    }
}
