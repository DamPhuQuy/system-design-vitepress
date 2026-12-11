import labcommon.Json;

import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.MessageDigest;
import java.util.*;

public class Benchmark {
    static final class Rng {
        private long seed;
        Rng(long seed) { this.seed = seed; }
        double nextDouble() {
            seed = (seed * 6364136223846793005L + 1442695040888963407L);
            return ((seed >>> 11) & 0x1FFFFFFFFFFFFFL) / (double) (1L << 53);
        }
        int nextInt(int bound) {
            return (int) Math.floor(nextDouble() * bound);
        }
    }

    static List<String> makeRecords(int n) {
        List<String> recs = new ArrayList<>(n);
        for (int i = 0; i < n; i++) {
            String id = String.format("%06d", i);
            recs.add(id + "|Paper " + id + "|campus-" + (i % 17));
        }
        return recs;
    }

    static List<Integer> makeKeys(int recordCount, int queryCount, long seed) {
        Rng rng = new Rng(seed);
        int hot = Math.max(1, recordCount / 10);
        List<Integer> keys = new ArrayList<>(queryCount);
        for (int i = 0; i < queryCount; i++) {
            if (rng.nextDouble() < 0.8) keys.add(rng.nextInt(hot));
            else if (rng.nextDouble() < 0.05) keys.add(recordCount + rng.nextInt(Math.max(1, recordCount / 20)));
            else keys.add(rng.nextInt(recordCount));
        }
        return keys;
    }

    static List<String> splitRow(String row) {
        int i1 = row.indexOf('|');
        int i2 = row.indexOf('|', i1 + 1);
        return List.of(row.substring(0, i1), row.substring(i1 + 1, i2), row.substring(i2 + 1));
    }

    static List<String> scanLookup(List<String> recs, int wanted) {
        for (String row : recs) {
            int i1 = row.indexOf('|');
            if (Integer.parseInt(row.substring(0, i1)) == wanted) return splitRow(row);
        }
        return null;
    }

    static List<String> indexedLookup(Map<String, String> idx, int wanted) {
        String row = idx.get(String.format("%06d", wanted));
        return row == null ? null : splitRow(row);
    }

    static long nearestRank(long[] values, int q) {
        long[] copy = values.clone();
        Arrays.sort(copy);
        int idx = Math.max(0, (q * copy.length + 99) / 100 - 1);
        return copy[idx];
    }

    static String sha256(String s) throws Exception {
        byte[] h = MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8));
        StringBuilder sb = new StringBuilder();
        for (byte b : h) sb.append(String.format("%02x", b));
        return sb.toString();
    }

    static Map<String, Object> runArm(String arm, List<String> recs, List<Integer> keys) throws Exception {
        long tSetup = System.nanoTime();
        Map<String, String> idx = null;
        if ("indexed".equals(arm)) {
            idx = new HashMap<>(recs.size() * 2);
            for (String r : recs) idx.put(r.substring(0, r.indexOf('|')), r);
        }
        double setupMs = (System.nanoTime() - tSetup) / 1e6;

        int warm = Math.min(100, keys.size());
        for (int i = 0; i < warm; i++) {
            if ("scan".equals(arm)) scanLookup(recs, keys.get(i));
            else indexedLookup(idx, keys.get(i));
        }

        long[] durs = new long[keys.size()];
        List<Object> results = new ArrayList<>(keys.size());
        long wall0 = System.nanoTime();
        for (int i = 0; i < keys.size(); i++) {
            int k = keys.get(i);
            long s = System.nanoTime();
            List<String> res = "scan".equals(arm) ? scanLookup(recs, k) : indexedLookup(idx, k);
            durs[i] = System.nanoTime() - s;
            results.add(res);
        }
        double wallMs = Math.max(1e-6, (System.nanoTime() - wall0) / 1e6);
        String digest = sha256(Json.stringify(results, false, 0));

        Map<String, Object> m = new LinkedHashMap<>();
        m.put("arm", arm);
        m.put("queries", keys.size());
        m.put("setup_ms", setupMs);
        m.put("p95_us", nearestRank(durs, 95) / 1000.0);
        m.put("throughput_per_s", keys.size() / (wallMs / 1000.0));
        m.put("cpu_ms", wallMs);
        m.put("result_digest", digest);
        return m;
    }

    static Map<String, Object> launchArm(String arm, int records, int queries, long seed) throws Exception {
        String javaBin = ProcessHandle.current().info().command().orElse("java");
        String cp = System.getProperty("java.class.path");
        Process p = new ProcessBuilder(javaBin, "-cp", cp, "Benchmark",
                "--worker", arm, "--records", String.valueOf(records),
                "--queries", String.valueOf(queries), "--seed", String.valueOf(seed)).start();
        String out = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
        if (p.waitFor() != 0) throw new RuntimeException("worker failed");
        return Json.asObj(Json.parse(out.trim()));
    }

    public static void main(String[] args) throws Exception {
        int pairs = 12, queries = 3000, records = 500;
        long seed = 4817;
        String out = "results.json", worker = "";
        for (int i = 0; i < args.length; i++) {
            switch (args[i]) {
                case "--pairs" -> pairs = Integer.parseInt(args[++i]);
                case "--queries" -> queries = Integer.parseInt(args[++i]);
                case "--records" -> records = Integer.parseInt(args[++i]);
                case "--seed" -> seed = Long.parseLong(args[++i]);
                case "--out" -> out = args[++i];
                case "--worker" -> worker = args[++i];
            }
        }
        if (!worker.isEmpty()) {
            System.out.println(Json.stringify(runArm(worker, makeRecords(records), makeKeys(records, queries, seed)), true, 0));
            return;
        }
        Rng rng = new Rng(seed + 991);
        List<Object> pairList = new ArrayList<>();
        for (int p = 0; p < pairs; p++) {
            List<String> order = rng.nextDouble() < 0.5 ? List.of("scan", "indexed") : List.of("indexed", "scan");
            Map<String, Map<String, Object>> arms = new LinkedHashMap<>();
            for (String arm : order) arms.put(arm, launchArm(arm, records, queries, seed + p));
            if (!Objects.equals(arms.get("scan").get("result_digest"), arms.get("indexed").get("result_digest"))) {
                throw new AssertionError("correctness mismatch in pair " + (p + 1));
            }
            Map<String, Object> pairObj = new LinkedHashMap<>();
            pairObj.put("pair", p + 1);
            pairObj.put("order", order);
            pairObj.put("scan", arms.get("scan"));
            pairObj.put("indexed", arms.get("indexed"));
            pairObj.put("correct", true);
            pairList.add(pairObj);
            System.out.printf("pair %d/%d: order=%s; same results; p95 %.2f->%.2f us; throughput %.0f->%.0f/s%n",
                    p + 1, pairs, order,
                    Json.asDouble(arms.get("scan").get("p95_us")),
                    Json.asDouble(arms.get("indexed").get("p95_us")),
                    Json.asDouble(arms.get("scan").get("throughput_per_s")),
                    Json.asDouble(arms.get("indexed").get("throughput_per_s")));
        }
        Map<String, Object> settings = new LinkedHashMap<>();
        settings.put("seed", seed);
        settings.put("pairs", pairs);
        settings.put("records", records);
        settings.put("queries_per_run", queries);
        settings.put("java", System.getProperty("java.version"));
        settings.put("record_shape", "id|title|campus");
        settings.put("hot_key_share", 0.8);
        settings.put("correctness_checked", true);

        Map<String, Object> report = new LinkedHashMap<>();
        report.put("format_version", 1);
        report.put("description", "Synthetic in-memory lookup; per-pair arms run in fresh child processes.");
        report.put("settings", settings);
        report.put("pairs", pairList);
        Files.writeString(Path.of(out), Json.stringify(report, true, 2) + "\n", StandardCharsets.UTF_8);
        System.out.println("wrote " + out);
    }
}
