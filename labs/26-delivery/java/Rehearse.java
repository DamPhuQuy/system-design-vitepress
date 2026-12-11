import labcommon.Json;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.MessageDigest;
import java.util.*;

public class Rehearse {
    private static final int LIMIT = 16 * 1024;

    static void check(boolean ok, String msg) {
        if (!ok) throw new RuntimeException(msg);
    }

    static String sha256Hex(byte[] b) throws Exception {
        byte[] h = MessageDigest.getInstance("SHA-256").digest(b);
        StringBuilder sb = new StringBuilder();
        for (byte x : h) sb.append(String.format("%02x", x));
        return sb.toString();
    }

    static String runCmd(Path cwd, String reject, String... argv) throws Exception {
        Process p = new ProcessBuilder(argv).directory(cwd.toFile()).start();
        String out = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8).trim();
        String err = new String(p.getErrorStream().readAllBytes(), StandardCharsets.UTF_8).trim();
        int rc = p.waitFor();
        if (reject == null) {
            check(rc == 0, Arrays.toString(argv) + " failed: " + err);
        } else {
            check(rc != 0 && err.contains(reject), "expected rejection '" + reject + "', got stderr='" + err + "'");
            System.out.println("Observed expected rejection: " + reject);
        }
        return out;
    }

    public static void main(String[] args) throws Exception {
        String javaBin = ProcessHandle.current().info().command().orElse("java");
        String cp = System.getProperty("java.class.path");
        Path shared = Files.exists(Path.of("26-delivery", "ci.sh"))
            ? Path.of("26-delivery").toAbsolutePath()
            : Path.of("..").toAbsolutePath();
        Path tmp = Files.createTempDirectory("java-delivery-");
        try {
            Files.copy(shared.resolve("ci.sh"), tmp.resolve("ci.sh"), StandardCopyOption.REPLACE_EXISTING);
            runCmd(tmp, null, "bash", shared.resolve("setup.sh").toString());

            var switchPtr = new Object() {
                String call(String target, String prior, String cand, String reject) throws Exception {
                    return runCmd(tmp, reject, javaBin, "-cp", cp, "Release", "promote", target, prior, cand);
                }
            };
            var probe = new Object() {
                String call(String target) throws Exception {
                    return runCmd(tmp, null, javaBin, "-cp", cp, "Release", "probe", target);
                }
            };
            var current = new Object() {
                String call(String target) throws Exception {
                    return Files.readString(tmp.resolve(target).resolve("current")).trim();
                }
            };
            var verifyPtr = new Object() {
                void call(String target, String wanted) throws Exception {
                    check(current.call(target).equals(wanted), target + " changed unexpectedly");
                }
            };
            var build = new Object() {
                String call(String src) throws Exception {
                    Files.writeString(tmp.resolve("src/__main__.py"), src);
                    return runCmd(tmp, null, "bash", "ci.sh");
                }
            };
            String revEnv = System.getenv("GITHUB_SHA");
            if (revEnv == null || revEnv.isEmpty()) revEnv = "local";
            final String revExpected = revEnv;

            var ingest = new Object() {
                String call(Map<String, Object> rec) throws Exception {
                    check(revExpected.equals(rec.get("revision")), "wrong source revision");
                    byte[] blob = Base64.getDecoder().decode((String) rec.get("payload"));
                    check(blob.length <= LIMIT, "package exceeds exercise limit");
                    String dg = sha256Hex(blob);
                    check(dg.equals(rec.get("sha256")), "transfer digest mismatch");
                    Files.write(tmp.resolve("store").resolve(dg + ".pyz"), blob);
                    return dg;
                }
            };

            var release = new Object() {
                void call(String cand, boolean expectRollback) throws Exception {
                    String old = current.call("live");
                    switchPtr.call("live", old, cand, null);
                    Process p = new ProcessBuilder(javaBin, "-cp", cp, "Release", "probe", "live").directory(tmp.toFile()).start();
                    String out = new String(p.getInputStream().readAllBytes()).trim();
                    String err = new String(p.getErrorStream().readAllBytes()).trim();
                    if (p.waitFor() != 0) {
                        switchPtr.call("live", cand, old, null);
                        verifyPtr.call("live", old);
                        System.out.println("Restored: " + probe.call("live"));
                        check(expectRollback && err.contains("wrong report"), err);
                        System.out.println("Detected wrong report and verified reversal.");
                        return;
                    }
                    System.out.println(out);
                    check(!expectRollback, "faulty candidate passed");
                    verifyPtr.call("live", cand);
                }
            };

            String source = Files.readString(tmp.resolve("src/__main__.py"));
            String old = build.call(source);
            switchPtr.call("live", "empty", old, null);
            System.out.println("Baseline: " + probe.call("live"));

            switchPtr.call("staging", "empty", old, null);
            String bad = build.call(source.replace("sum(values)", "sum(max(0, n) for n in values)"));
            switchPtr.call("staging", old, bad, null);
            System.out.println("Weak staging check: " + probe.call("staging"));
            release.call(bad, true);
            switchPtr.call("live", bad, old, "stale approval");
            verifyPtr.call("live", old);
            Files.writeString(tmp.resolve("store").resolve(bad + ".pyz"), "x", StandardOpenOption.APPEND);
            switchPtr.call("live", old, bad, "artifact mismatch");
            verifyPtr.call("live", old);

            String ciTxt = Files.readString(tmp.resolve("ci.sh"));
            Files.writeString(tmp.resolve("ci.sh"), ciTxt.replace("digest=$(sha256sum",
                "check '60\\n44\\n-4\\n' 100\ndigest=$(sha256sum"));
            runCmd(tmp, "expected 100, got 104", "bash", "ci.sh");

            String fixed = build.call(source + "\n# Signed cancellations are part of the report contract.\n");
            switchPtr.call("staging", bad, fixed, null);
            System.out.println("Corrected staging: " + probe.call("staging"));
            byte[] blob = Files.readAllBytes(tmp.resolve("store").resolve(fixed + ".pyz"));
            Map<String, Object> rec = new LinkedHashMap<>();
            rec.put("revision", revExpected);
            rec.put("sha256", fixed);
            rec.put("payload", Base64.getEncoder().encodeToString(blob));

            for (var tc : List.of(
                    List.of("sha256", "0".repeat(64), "transfer digest mismatch"),
                    List.of("revision", "unexpected", "wrong source revision"))) {
                var badRec = new LinkedHashMap<>(rec);
                badRec.put(tc.get(0), tc.get(1));
                boolean caught = false;
                try { ingest.call(badRec); } catch (RuntimeException e) {
                    check(tc.get(2).equals(e.getMessage()), e.getMessage());
                    caught = true;
                }
                check(caught, "accepted invalid");
                verifyPtr.call("live", old);
            }
            release.call(ingest.call(rec), false);
            System.out.println("Release checks passed.");
        } finally {
            try (var walk = Files.walk(tmp)) {
                walk.sorted(Comparator.reverseOrder()).forEach(x -> { try { Files.deleteIfExists(x); } catch (IOException ignored) {} });
            }
        }
    }
}
