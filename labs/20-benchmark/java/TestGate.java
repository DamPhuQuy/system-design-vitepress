import labcommon.Json;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;

public class TestGate {
    static Map<String, Object> report(double[] p95Changes, double[] tpLosses, Object correct) {
        List<Object> pairs = new ArrayList<>();
        String hexA = "a".repeat(64);
        for (int i = 0; i < p95Changes.length; i++) {
            double scanP95 = 100.0, scanRate = 1000.0;
            Map<String, Object> scan = new LinkedHashMap<>();
            scan.put("arm", "scan");
            scan.put("queries", 100);
            scan.put("result_digest", hexA);
            scan.put("p95_us", scanP95);
            scan.put("throughput_per_s", scanRate);

            Map<String, Object> indexed = new LinkedHashMap<>();
            indexed.put("arm", "indexed");
            indexed.put("queries", 100);
            indexed.put("result_digest", hexA);
            indexed.put("p95_us", scanP95 * (1.0 + p95Changes[i] / 100.0));
            indexed.put("throughput_per_s", scanRate * (1.0 - tpLosses[i] / 100.0));

            Map<String, Object> pair = new LinkedHashMap<>();
            pair.put("pair", i + 1);
            pair.put("correct", correct);
            pair.put("scan", scan);
            pair.put("indexed", indexed);
            pairs.add(pair);
        }
        Map<String, Object> settings = new LinkedHashMap<>();
        settings.put("pairs", pairs.size());
        settings.put("queries_per_run", 100);
        settings.put("correctness_checked", true);

        Map<String, Object> rep = new LinkedHashMap<>();
        rep.put("format_version", 1);
        rep.put("pairs", pairs);
        rep.put("settings", settings);
        return rep;
    }

    static void check(boolean ok, String msg) {
        if (!ok) throw new AssertionError(msg);
    }

    @SuppressWarnings("unchecked")
    public static void main(String[] args) throws Exception {
        double[] z6 = new double[6];
        var d = report(z6, z6, true);
        ((Map<String, Object>) d.get("settings")).put("correctness_checked", false);
        check("INCONCLUSIVE".equals(Gate.evaluate(d).status()), "unchecked");
        d.remove("settings");
        check("INCONCLUSIVE".equals(Gate.evaluate(d).status()), "missing settings");

        List<Map.Entry<String, Object>> bads = List.of(
            Map.entry("result_digest", "unknown"),
            Map.entry("p95_us", true),
            Map.entry("throughput_per_s", "100"),
            Map.entry("p95_us", Double.POSITIVE_INFINITY),
            Map.entry("p95_us", Double.NaN),
            Map.entry("arm", "swapped")
        );
        for (var b : bads) {
            var r = report(z6, z6, true);
            var p0 = (Map<String, Object>) ((List<Object>) r.get("pairs")).get(0);
            ((Map<String, Object>) p0.get("scan")).put(b.getKey(), b.getValue());
            ((Map<String, Object>) p0.get("indexed")).put(b.getKey(), b.getValue());
            check("INCONCLUSIVE".equals(Gate.evaluate(r).status()), "bad " + b.getKey());
        }

        check("REGRESSION".equals(Gate.evaluate(report(z6, new double[]{10,10,10,10,10,10}, true)).status()), "tp loss");
        var r2 = report(z6, z6, true);
        ((Map<String, Object>) ((List<Object>) r2.get("pairs")).get(0)).put("pair", 2);
        check("INCONCLUSIVE".equals(Gate.evaluate(r2).status()), "dup pair");

        Path sample = Path.of("20-benchmark", "sample.json");
        if (!Files.exists(sample)) sample = Path.of("..", "sample.json");
        var data = Json.asObj(Json.parse(Files.readString(sample)));
        check("PASS".equals(Gate.evaluate(data).status()), "sample PASS");
        var scan0 = Json.asObj(Json.asObj(Json.asArr(data.get("pairs")).get(0)).get("scan"));
        scan0.put("result_digest", "0".repeat(64));
        check("REGRESSION".equals(Gate.evaluate(data).status()), "sample digest");
        scan0.put("queries", 0);
        check("INCONCLUSIVE".equals(Gate.evaluate(data).status()), "sample queries");

        check("PASS".equals(Gate.evaluate(report(new double[]{0,1,0,-1,1,0}, new double[]{0,1,-1,0,1,0}, true)).status()), "pass");
        check("REGRESSION".equals(Gate.evaluate(report(new double[]{9,10,11,10,9,10}, z6, true)).status()), "reg");
        check("INCONCLUSIVE".equals(Gate.evaluate(report(new double[]{0,2,4,6,8,10}, z6, true)).status()), "inc");
        check("REGRESSION".equals(Gate.evaluate(report(z6, z6, false)).status()), "correct=false");
        check("INCONCLUSIVE".equals(Gate.evaluate(report(new double[4], new double[4], true)).status()), "too few");
        System.out.println("Ran 9 Java gate tests: OK");
    }
}
