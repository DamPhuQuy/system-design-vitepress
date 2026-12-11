import labcommon.Json;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;

public class Gate {
    private static final double[] T95 = {
        0, 12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228,
        2.201, 2.179, 2.160, 2.145, 2.131, 2.120, 2.110, 2.101, 2.093, 2.086, 2.080,
        2.074, 2.069, 2.064, 2.060, 2.056, 2.052, 2.048, 2.045, 2.042
    };
    private static final int MIN_PAIRS = 5;
    private static final double MAX_P95_REGRESSION_PERCENT = 5.0;
    private static final double MAX_THROUGHPUT_LOSS_PERCENT = 5.0;

    public record Decision(String status, String reason, Map<String, double[]> intervals) {}

    public static double[] meanInterval(List<Double> values) {
        int n = values.size();
        if (n < MIN_PAIRS) return null;
        double sum = 0;
        for (double v : values) sum += v;
        double mean = sum / n;
        double sq = 0;
        for (double v : values) sq += (v - mean) * (v - mean);
        double sd = Math.sqrt(sq / (n - 1));
        double crit = n - 1 < T95.length ? T95[n - 1] : 1.96;
        double hw = crit * sd / Math.sqrt(n);
        return new double[]{mean, mean - hw, mean + hw};
    }

    private static boolean isStrictInt(Object v) {
        return v instanceof Integer || v instanceof Long;
    }

    private static boolean isStrictNum(Object v) {
        return v instanceof Number n && Double.isFinite(n.doubleValue());
    }

    private static boolean isHex64(Object v) {
        if (!(v instanceof String s) || s.length() != 64) return false;
        for (int i = 0; i < 64; i++) {
            char c = s.charAt(i);
            if (!((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f'))) return false;
        }
        return true;
    }

    @SuppressWarnings("unchecked")
    public static Decision evaluate(Object reportObj) {
        if (!(reportObj instanceof Map<?, ?> rawRep)) {
            return new Decision("INCONCLUSIVE", "Expected a report object.", Map.of());
        }
        Map<String, Object> rep = (Map<String, Object>) rawRep;
        if (!(rep.get("pairs") instanceof List<?> rawPairs) || rawPairs.isEmpty()) {
            return new Decision("INCONCLUSIVE", "No paired runs are present.", Map.of());
        }
        List<Map<String, Object>> pairs = new ArrayList<>();
        for (Object rp : rawPairs) {
            if (!(rp instanceof Map<?, ?> m)) return new Decision("INCONCLUSIVE", "Invalid pair.", Map.of());
            pairs.add((Map<String, Object>) m);
        }
        for (var p : pairs) {
            if (Boolean.FALSE.equals(p.get("correct"))) return new Decision("REGRESSION", "Reported correctness failure.", Map.of());
        }
        for (var p : pairs) {
            if (!Boolean.TRUE.equals(p.get("correct"))) return new Decision("INCONCLUSIVE", "Missing correctness evidence.", Map.of());
        }
        List<Long> ids = new ArrayList<>();
        for (var p : pairs) {
            if (!isStrictInt(p.get("pair"))) return new Decision("INCONCLUSIVE", "Missing or duplicate pair number.", Map.of());
            ids.add(((Number) p.get("pair")).longValue());
        }
        Collections.sort(ids);
        for (int i = 0; i < ids.size(); i++) {
            if (ids.get(i) != i + 1L) return new Decision("INCONCLUSIVE", "Missing or duplicate pair number.", Map.of());
        }
        if (!isStrictInt(rep.get("format_version")) || ((Number) rep.get("format_version")).longValue() != 1L) {
            return new Decision("INCONCLUSIVE", "Unsupported report format.", Map.of());
        }
        if (!(rep.get("settings") instanceof Map<?, ?> rawSettings)) {
            return new Decision("INCONCLUSIVE", "Missing settings.", Map.of());
        }
        Map<String, Object> settings = (Map<String, Object>) rawSettings;
        if (!Boolean.TRUE.equals(settings.get("correctness_checked"))) {
            return new Decision("INCONCLUSIVE", "Missing confirmation of correctness checks.", Map.of());
        }
        if (!isStrictInt(settings.get("pairs")) || ((Number) settings.get("pairs")).longValue() != pairs.size()) {
            return new Decision("INCONCLUSIVE", "Incomplete report.", Map.of());
        }
        if (!isStrictInt(settings.get("queries_per_run")) || ((Number) settings.get("queries_per_run")).longValue() < 1L) {
            return new Decision("INCONCLUSIVE", "Incomplete sample.", Map.of());
        }
        long n = ((Number) settings.get("queries_per_run")).longValue();

        List<Double> p95Change = new ArrayList<>();
        List<Double> tpLoss = new ArrayList<>();
        for (var p : pairs) {
            if (!(p.get("scan") instanceof Map<?, ?> rawA) || !(p.get("indexed") instanceof Map<?, ?> rawB)) {
                return new Decision("INCONCLUSIVE", "Missing arm.", Map.of());
            }
            Map<String, Object> a = (Map<String, Object>) rawA;
            Map<String, Object> b = (Map<String, Object>) rawB;
            if (!isStrictInt(a.get("queries")) || ((Number) a.get("queries")).longValue() != n ||
                !isStrictInt(b.get("queries")) || ((Number) b.get("queries")).longValue() != n) {
                return new Decision("INCONCLUSIVE", "Incomplete sample.", Map.of());
            }
            for (var entry : List.of(Map.entry("scan", a), Map.entry("indexed", b))) {
                Map<String, Object> arm = entry.getValue();
                if (!entry.getKey().equals(arm.get("arm"))) return new Decision("INCONCLUSIVE", "Arm label mismatch.", Map.of());
                if (!isHex64(arm.get("result_digest"))) return new Decision("INCONCLUSIVE", "Invalid result digest.", Map.of());
                if (!isStrictNum(arm.get("p95_us")) || !isStrictNum(arm.get("throughput_per_s"))) {
                    return new Decision("INCONCLUSIVE", "Expected numeric measurements.", Map.of());
                }
            }
            if (!Objects.equals(a.get("result_digest"), b.get("result_digest"))) {
                return new Decision("REGRESSION", "The correctness oracle failed in at least one pair.", Map.of());
            }
            double ap = ((Number) a.get("p95_us")).doubleValue();
            double bp = ((Number) b.get("p95_us")).doubleValue();
            double ar = ((Number) a.get("throughput_per_s")).doubleValue();
            double br = ((Number) b.get("throughput_per_s")).doubleValue();
            if (!(ap > 0 && bp > 0 && ar > 0 && br > 0)) {
                return new Decision("INCONCLUSIVE", "Measurements must be positive.", Map.of());
            }
            double dp = 100.0 * (bp - ap) / ap;
            double dt = 100.0 * (ar - br) / ar;
            if (!Double.isFinite(dp) || !Double.isFinite(dt)) {
                return new Decision("INCONCLUSIVE", "Nonfinite paired change.", Map.of());
            }
            p95Change.add(dp);
            tpLoss.add(dt);
        }
        if (pairs.size() < MIN_PAIRS) {
            return new Decision("INCONCLUSIVE", "Need at least " + MIN_PAIRS + " independent pairs.", Map.of());
        }
        double[] p95Ci = meanInterval(p95Change);
        double[] tpCi = meanInterval(tpLoss);
        Map<String, double[]> ivs = new LinkedHashMap<>();
        ivs.put("p95_change_percent", p95Ci);
        ivs.put("throughput_loss_percent", tpCi);
        if (p95Ci[1] > MAX_P95_REGRESSION_PERCENT || tpCi[1] > MAX_THROUGHPUT_LOSS_PERCENT) {
            return new Decision("REGRESSION", "At least one interval is wholly beyond its adverse-change margin.", ivs);
        }
        if (p95Ci[2] <= MAX_P95_REGRESSION_PERCENT && tpCi[2] <= MAX_THROUGHPUT_LOSS_PERCENT) {
            return new Decision("PASS", "Both upper confidence bounds meet their non-inferiority margins.", ivs);
        }
        return new Decision("INCONCLUSIVE", "At least one interval crosses its non-inferiority margin.", ivs);
    }

    public static void main(String[] args) {
        if (args.length != 1) {
            System.err.println("usage: Gate <results.json>");
            System.exit(2);
        }
        Object report;
        try {
            report = Json.parse(Files.readString(Path.of(args[0])));
        } catch (Exception ex) {
            System.out.println("INCONCLUSIVE: cannot read benchmark report: " + ex.getMessage());
            System.exit(2);
            return;
        }
        Decision dec = evaluate(report);
        System.out.println(dec.status() + ": " + dec.reason());
        for (var e : dec.intervals().entrySet()) {
            double[] iv = e.getValue();
            System.out.printf("  %s: mean %.2f%%, 95%% CI [%.2f%%, %.2f%%]%n", e.getKey(), iv[0], iv[1], iv[2]);
        }
        System.out.println("  Margins: p95 regression <= 5%; throughput loss <= 5%.");
        System.exit(switch (dec.status()) {
            case "PASS" -> 0;
            case "REGRESSION" -> 1;
            default -> 2;
        });
    }
}
