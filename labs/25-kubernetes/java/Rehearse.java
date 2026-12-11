import labcommon.Json;

import java.nio.file.*;
import java.util.*;
import java.util.function.*;

public class Rehearse {
    public static final class Failure extends RuntimeException {
        public Failure(String msg) { super(msg); }
    }

    public record PodSummary(String phase, boolean ready, String probe) {}

    public static final class Snapshot {
        public boolean current;
        public int ready, available, updated, desired;
        public String selector, revision, template;
        public List<String> destinations;
        public Map<String, PodSummary> pods;

        public Snapshot copy() {
            Snapshot c = new Snapshot();
            c.current = current; c.ready = ready; c.available = available; c.updated = updated; c.desired = desired;
            c.selector = selector; c.revision = revision; c.template = template;
            c.destinations = new ArrayList<>(destinations);
            c.pods = new LinkedHashMap<>(pods);
            return c;
        }
    }

    public record ProbeCheck(int status, String pod, String transport) {}

    @FunctionalInterface
    public interface Runner {
        String run(List<String> argv, Map<String, String> env);
    }

    public static String defaultRun(List<String> argv, Map<String, String> env) {
        try {
            ProcessBuilder pb = new ProcessBuilder(argv);
            pb.environment().clear();
            pb.environment().putAll(env);
            pb.redirectErrorStream(true);
            Process p = pb.start();
            String out = new String(p.getInputStream().readAllBytes()).trim();
            if (p.waitFor() != 0) throw new Failure(String.join(" ", argv.subList(0, Math.min(3, argv.size()))) + " failed: " + out);
            return out;
        } catch (Failure f) {
            throw f;
        } catch (Exception e) {
            throw new Failure(argv.get(0) + " could not finish: " + e.getMessage());
        }
    }

    public static Map<String, String> localEnv(Map<String, String> envIn, Predicate<String> whichFn, Runner runner) {
        List<String> missing = new ArrayList<>();
        for (String cmd : List.of("docker", "kind", "kubectl")) {
            if (!whichFn.test(cmd)) missing.add(cmd);
        }
        if (!missing.isEmpty()) throw new Failure("Missing " + String.join(", ", missing));
        Map<String, String> env = new LinkedHashMap<>(envIn);
        env.put("KIND_EXPERIMENTAL_PROVIDER", "docker");
        String host = env.getOrDefault("DOCKER_HOST", "");
        if (env.containsKey("DOCKER_CONTEXT") || host.isEmpty()) {
            host = runner.run(List.of("docker", "context", "inspect", "--format", "{{.Endpoints.docker.Host}}"), env);
        }
        if (!host.startsWith("unix:///")) throw new Failure("Select a local Docker Unix socket for this disposable lab.");
        env.remove("DOCKER_CONTEXT");
        env.put("DOCKER_HOST", host);
        return env;
    }

    @SuppressWarnings("unchecked")
    public static Snapshot state(Map<String, Object> dep, Map<String, Object> pods, Map<String, Object> slices, Map<String, Object> svc) {
        var meta = Json.asObj(dep.get("metadata"));
        var spec = Json.asObj(dep.get("spec"));
        var status = dep.containsKey("status") ? Json.asObj(dep.get("status")) : Map.<String, Object>of();
        long gen = Json.asLong(meta.get("generation"));
        long obsGen = status.containsKey("observedGeneration") ? Json.asLong(status.get("observedGeneration")) : 0;

        Snapshot s = new Snapshot();
        s.current = obsGen >= gen;
        s.ready = status.containsKey("readyReplicas") ? (int) Json.asLong(status.get("readyReplicas")) : 0;
        s.available = status.containsKey("availableReplicas") ? (int) Json.asLong(status.get("availableReplicas")) : 0;
        s.updated = status.containsKey("updatedReplicas") ? (int) Json.asLong(status.get("updatedReplicas")) : 0;
        s.desired = (int) Json.asLong(spec.get("replicas"));
        s.selector = Json.asStr(Json.asObj(Json.asObj(svc.get("spec")).get("selector")).get("app"));
        if (meta.get("annotations") instanceof Map<?, ?> ann) {
            Object r = ann.get("deployment.kubernetes.io/revision");
            if (r != null) s.revision = r.toString();
        }
        var tmplContainers = Json.asArr(Json.asObj(Json.asObj(spec.get("template")).get("spec")).get("containers"));
        s.template = Json.asStr(Json.asObj(Json.asObj(Json.asObj(tmplContainers.get(0)).get("readinessProbe")).get("httpGet")).get("path"));

        s.pods = new LinkedHashMap<>();
        for (Object rp : Json.asArr(pods.get("items"))) {
            var pod = Json.asObj(rp);
            var pm = Json.asObj(pod.get("metadata"));
            if (pm.get("deletionTimestamp") != null) continue;
            var ps = Json.asObj(pod.get("status"));
            boolean rdy = false;
            if (ps.get("conditions") instanceof List<?> conds) {
                for (Object rc : conds) {
                    var c = Json.asObj(rc);
                    if ("Ready".equals(c.get("type")) && "True".equals(c.get("status"))) rdy = true;
                }
            }
            var cs = Json.asArr(Json.asObj(pod.get("spec")).get("containers"));
            String pr = Json.asStr(Json.asObj(Json.asObj(Json.asObj(cs.get(0)).get("readinessProbe")).get("httpGet")).get("path"));
            s.pods.put(Json.asStr(pm.get("name")), new PodSummary(Json.asStr(ps.get("phase")), rdy, pr));
        }

        Set<String> destSet = new TreeSet<>();
        for (Object rs : Json.asArr(slices.get("items"))) {
            var sl = Json.asObj(rs);
            if (!(sl.get("endpoints") instanceof List<?> eps)) continue;
            for (Object re : eps) {
                var e = Json.asObj(re);
                if (e.get("conditions") instanceof Map<?, ?> conds) {
                    if (Boolean.FALSE.equals(conds.get("ready"))) continue;
                    if (Boolean.TRUE.equals(conds.get("terminating"))) continue;
                }
                destSet.add(Json.asStr(Json.asObj(e.get("targetRef")).get("name")));
            }
        }
        s.destinations = new ArrayList<>(destSet);
        return s;
    }

    public static boolean matches(String stage, Snapshot s, Map<String, ProbeCheck> checks) {
        Set<String> healthy = new TreeSet<>();
        Set<String> broken = new TreeSet<>();
        for (var e : s.pods.entrySet()) {
            if (e.getValue().ready() && "/ready".equals(e.getValue().probe())) healthy.add(e.getKey());
            if (!e.getValue().ready() && "Running".equals(e.getValue().phase()) && "/missing".equals(e.getValue().probe())) broken.add(e.getKey());
        }
        if (!s.current || s.desired != 2 || s.ready != 2 || s.available != 2) return false;
        if (healthy.size() != 2 || !checks.containsKey("local") || checks.get("local").status() != 200) return false;
        ProbeCheck route = checks.getOrDefault("route", new ProbeCheck(0, "", ""));
        boolean routed = route.status() == 200 && healthy.contains(route.pod());
        if ("broken-route".equals(stage)) {
            return "missing".equals(s.selector) && s.destinations.isEmpty() && s.updated == 2 &&
                "/ready".equals(s.template) && s.pods.size() == 2 &&
                Set.of("ConnectionRefusedError", "TimeoutError", "ConnectionResetError").contains(route.transport());
        }
        if (!"lab-api".equals(s.selector) || !new TreeSet<>(s.destinations).equals(healthy) || !routed) return false;
        if ("broken-probe".equals(stage)) {
            ProbeCheck pr = checks.getOrDefault("new_probe", new ProbeCheck(0, "", ""));
            return "/missing".equals(s.template) && s.updated == 1 && broken.size() == 1 &&
                pr.status() == 404 && broken.contains(pr.pod());
        }
        return Set.of("baseline", "undo", "repaired").contains(stage) &&
            "/ready".equals(s.template) && s.updated == 2 && s.pods.size() == 2;
    }

    public interface ProbeFn {
        ProbeCheck probe(String pod, String host, String port, String path);
    }

    public static final class Drill {
        public final String cfg, name;
        public final Map<String, String> env;
        public Runner runner = Rehearse::defaultRun;
        public Runnable sleepFn = () -> { try { Thread.sleep(2000); } catch (InterruptedException ignored) {} };
        public Supplier<Snapshot> snapshotFn;
        public ProbeFn probeFn;
        public Runnable eventsFn = () -> {};
        public Runnable exerciseFn = () -> {};

        public Drill(Map<String, String> envIn, Path root, String name) {
            this.name = name;
            this.cfg = root.resolve("config").toString();
            this.env = new LinkedHashMap<>(envIn);
            this.env.put("KUBECONFIG", cfg);
        }

        public Snapshot waitStage(String stage) {
            long end = System.nanoTime() + 100_000_000_000L;
            int streak = 0;
            Snapshot last = null;
            while (System.nanoTime() < end) {
                boolean ok = false;
                try {
                    last = snapshotFn.get();
                    Map<String, ProbeCheck> checks = new LinkedHashMap<>();
                    String firstReady = last.pods.entrySet().stream()
                        .filter(e -> e.getValue().ready()).map(Map.Entry::getKey).findFirst().orElse(null);
                    if (firstReady != null) {
                        checks.put("local", probeFn.probe(firstReady, "127.0.0.1", "8080", "/"));
                        checks.put("route", probeFn.probe(firstReady, "api", "80", "/"));
                    }
                    if ("broken-probe".equals(stage)) {
                        for (var e : last.pods.entrySet()) {
                            if ("/missing".equals(e.getValue().probe()) && "Running".equals(e.getValue().phase())) {
                                checks.put("new_probe", probeFn.probe(e.getKey(), "127.0.0.1", "8080", "/missing"));
                                break;
                            }
                        }
                    }
                    ok = matches(stage, last, checks);
                } catch (Failure f) {
                    ok = false;
                }
                streak = ok ? streak + 1 : 0;
                if (streak >= 2) return last;
                sleepFn.run();
            }
            throw new Failure("Could not verify " + stage);
        }

        public void execute() {
            String clusters = runner.run(List.of("kind", "get", "clusters"), env);
            if (Arrays.asList(clusters.split("\\R")).contains(name)) {
                throw new Failure("Unexpected name collision. No cluster changed.");
            }
            try {
                runner.run(List.of("kind", "create", "cluster", "--name", name, "--kubeconfig", cfg, "--wait", "120s"), env);
                exerciseFn.run();
            } catch (RuntimeException ex) {
                eventsFn.run();
                runner.run(List.of("kind", "delete", "cluster", "--name", name), env);
                throw ex;
            }
            runner.run(List.of("kind", "delete", "cluster", "--name", name), env);
        }
    }

    public static void main(String[] args) {
        boolean preflight = Arrays.asList(args).contains("--preflight");
        try {
            localEnv(System.getenv(), cmd -> {
                try {
                    return new ProcessBuilder("sh", "-c", "command -v " + cmd + " >/dev/null 2>&1").start().waitFor() == 0;
                } catch (Exception e) { return false; }
            }, Rehearse::defaultRun);
            if (preflight) System.out.println("Local CLI checks passed.");
        } catch (Failure f) {
            System.err.println("Stopped. " + f.getMessage());
            System.exit(1);
        }
    }
}
