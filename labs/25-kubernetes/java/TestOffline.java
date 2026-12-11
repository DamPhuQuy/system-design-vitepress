import com.sun.net.httpserver.HttpServer;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;

public class TestOffline {
    static void check(boolean ok, String msg) {
        if (!ok) throw new AssertionError(msg);
    }

    static Rehearse.Snapshot makeSnap() {
        var probe = Map.<String, Object>of("httpGet", Map.of("path", "/ready"));
        var tmpl = Map.<String, Object>of("containers", List.of(Map.of("readinessProbe", probe)));
        var dep = Map.<String, Object>of(
            "metadata", Map.of("generation", 2L, "annotations", Map.of("deployment.kubernetes.io/revision", "1")),
            "status", Map.of("observedGeneration", 2L, "readyReplicas", 2L, "availableReplicas", 2L, "updatedReplicas", 2L),
            "spec", Map.of("replicas", 2L, "template", Map.of("spec", tmpl))
        );
        var pods = Map.<String, Object>of("items", List.of(
            Map.of("metadata", Map.of("name", "a"), "spec", tmpl,
                   "status", Map.of("phase", "Running", "conditions", List.of(Map.of("type", "Ready", "status", "True")))),
            Map.of("metadata", Map.of("name", "b"), "spec", tmpl,
                   "status", Map.of("phase", "Running", "conditions", List.of(Map.of("type", "Ready", "status", "True"))))
        ));
        var slices = Map.<String, Object>of("items", List.of(
            Map.of("endpoints", List.of(Map.of("targetRef", Map.of("name", "a"), "conditions", Map.of("ready", true)))),
            Map.of("endpoints", List.of(Map.of("targetRef", Map.of("name", "b"), "conditions", Map.of("ready", true))))
        ));
        return Rehearse.state(dep, pods, slices, Map.of("spec", Map.of("selector", Map.of("app", "lab-api"))));
    }

    public static void main(String[] args) throws Exception {
        // 1. Health & fault stages
        var s = makeSnap();
        Map<String, Rehearse.ProbeCheck> checks = new LinkedHashMap<>();
        checks.put("local", new Rehearse.ProbeCheck(200, "", ""));
        checks.put("route", new Rehearse.ProbeCheck(200, "a", ""));
        for (String st : List.of("baseline", "undo", "repaired")) check(Rehearse.matches(st, s, checks), st);
        var bad = s.copy(); bad.current = false;
        check(!Rehearse.matches("baseline", bad, checks), "current=false");

        s.updated = 1; s.template = "/missing";
        s.pods.put("c", new Rehearse.PodSummary("Running", false, "/missing"));
        check(!Rehearse.matches("broken-probe", s, checks), "needs new_probe");
        checks.put("new_probe", new Rehearse.ProbeCheck(404, "c", ""));
        check(Rehearse.matches("broken-probe", s, checks), "broken-probe");

        var s2 = makeSnap();
        s2.selector = "missing"; s2.destinations = List.of();
        Map<String, Rehearse.ProbeCheck> c2 = new LinkedHashMap<>();
        c2.put("local", new Rehearse.ProbeCheck(200, "", ""));
        c2.put("route", new Rehearse.ProbeCheck(0, "", "ConnectionRefusedError"));
        check(Rehearse.matches("broken-route", s2, c2), "broken-route");
        c2.put("local", new Rehearse.ProbeCheck(404, "", ""));
        check(!Rehearse.matches("broken-route", s2, c2), "broken-route local 404");

        // 2. Streak reset, collision, scoped cleanup, remote docker
        Path tmp = Files.createTempDirectory("java-k8s-");
        try {
            var d = new Rehearse.Drill(Map.of(), tmp, "unique");
            d.sleepFn = () -> {};
            int[] calls = {0};
            var snap = makeSnap();
            d.snapshotFn = () -> {
                calls[0]++;
                if (calls[0] == 2) throw new Rehearse.Failure("transient");
                return snap;
            };
            d.probeFn = (pod, host, port, p) -> new Rehearse.ProbeCheck(200, "a", "");
            d.waitStage("baseline");
            check(calls[0] == 4, "streak reset");

            var d2 = new Rehearse.Drill(Map.of(), tmp, "unique");
            int[] rcalls = {0};
            d2.runner = (argv, env) -> { rcalls[0]++; return "unique"; };
            boolean threw = false;
            try { d2.execute(); } catch (Rehearse.Failure f) { threw = true; }
            check(threw && rcalls[0] == 1, "collision");

            var d3 = new Rehearse.Drill(Map.of(), tmp, "unique");
            List<List<String>> log = new ArrayList<>();
            d3.exerciseFn = () -> { throw new Rehearse.Failure("injected"); };
            d3.runner = (argv, env) -> {
                check(d3.cfg.equals(env.get("KUBECONFIG")), "kubeconfig");
                log.add(argv);
                return "";
            };
            threw = false;
            try { d3.execute(); } catch (Rehearse.Failure f) { threw = true; }
            check(threw && log.get(log.size() - 1).equals(List.of("kind", "delete", "cluster", "--name", "unique")), "cleanup");

            boolean remote = false;
            try {
                Rehearse.localEnv(Map.of("DOCKER_HOST", "tcp://example.invalid"), cmd -> true, (a, e) -> "");
            } catch (Rehearse.Failure f) { remote = true; }
            check(remote, "remote docker");

            // 3. Loopback HTTP observer
            String host = InetAddress.getLocalHost().getHostName();
            HttpServer srv = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            srv.createContext("/", ex -> {
                String p = ex.getRequestURI().getPath();
                int st = ("/".equals(p) || "/ready".equals(p)) ? 200 : 404;
                byte[] b = (host + "\n").getBytes(StandardCharsets.UTF_8);
                ex.sendResponseHeaders(st, b.length);
                ex.getResponseBody().write(b);
                ex.close();
            });
            srv.start();
            int port = srv.getAddress().getPort();
            HttpClient client = HttpClient.newHttpClient();
            for (var e : List.of(Map.entry("/", 200), Map.entry("/ready", 200), Map.entry("/missing", 404))) {
                var resp = client.send(HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + e.getKey())).build(),
                                       HttpResponse.BodyHandlers.ofString());
                check(resp.statusCode() == e.getValue() && resp.body().trim().equals(host), "http " + e.getKey());
            }
            srv.stop(0);
            boolean closed = false;
            try {
                client.send(HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/")).build(),
                            HttpResponse.BodyHandlers.ofString());
            } catch (IOException ex) { closed = true; }
            check(closed, "closed socket error");
            System.out.println("Ran 8 Java k8s offline tests: OK");
        } finally {
            try (var walk = Files.walk(tmp)) {
                walk.sorted(Comparator.reverseOrder()).forEach(x -> { try { Files.deleteIfExists(x); } catch (IOException ignored) {} });
            }
        }
    }
}
