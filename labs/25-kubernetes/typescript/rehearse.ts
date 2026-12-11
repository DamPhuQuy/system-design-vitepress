/** Exercise the two faults in section 25.7 against a disposable local kind cluster. */
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const MANIFEST = path.resolve(import.meta.dirname, "..", "api.yaml");
export const NS = "practice";

export class Failure extends Error {}

export interface PodSummary {
  phase: string;
  ready: boolean;
  probe: string;
}

export interface ClusterSnapshot {
  current: boolean;
  ready: number;
  available: number;
  updated: number;
  desired: number;
  selector: string | undefined;
  revision: string | undefined;
  template: string;
  destinations: string[];
  pods: Record<string, PodSummary>;
}

export interface ProbeCheck {
  status?: number;
  pod?: string;
  transport?: string;
}

export function defaultRun(argv: string[], env: NodeJS.ProcessEnv, timeoutMs = 35_000): string {
  try {
    return execFileSync(argv[0], argv.slice(1), {
      env,
      encoding: "utf8",
      timeout: timeoutMs,
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  } catch (err: any) {
    const detail = String(err.stderr || err.stdout || err.message).trim().slice(-900);
    throw new Failure(`${argv.slice(0, 3).join(" ")} failed: ${detail}`);
  }
}

export function whichCmd(cmd: string, pathEnv = process.env.PATH ?? ""): string | null {
  for (const dir of pathEnv.split(path.delimiter)) {
    if (!dir) continue;
    const p = path.join(dir, cmd);
    try {
      fs.accessSync(p, fs.constants.X_OK);
      return p;
    } catch {}
  }
  return null;
}

export function localEnv(
  envIn: NodeJS.ProcessEnv = process.env,
  which: (cmd: string) => string | null = (c) => whichCmd(c, envIn.PATH ?? ""),
  runner: (argv: string[], env: NodeJS.ProcessEnv) => string = defaultRun,
): NodeJS.ProcessEnv {
  const missing = ["docker", "kind", "kubectl"].filter((c) => !which(c));
  if (missing.length > 0) {
    throw new Failure(`Missing ${missing.join(", ")}. See 25-kubernetes/README.md for prerequisites.`);
  }
  const env: NodeJS.ProcessEnv = { ...envIn, KIND_EXPERIMENTAL_PROVIDER: "docker" };
  let host = env.DOCKER_HOST ?? "";
  if (env.DOCKER_CONTEXT || !host) {
    host = runner(["docker", "context", "inspect", "--format", "{{.Endpoints.docker.Host}}"], env);
  }
  if (!host.startsWith("unix:///")) {
    throw new Failure("Select a local Docker Unix socket for this disposable lab.");
  }
  delete env.DOCKER_CONTEXT;
  env.DOCKER_HOST = host;
  if (!fs.existsSync(MANIFEST)) throw new Failure(`Missing ${MANIFEST}`);
  console.log("Docker", runner(["docker", "version", "--format", "{{.Server.Version}}"], env));
  console.log(runner(["kind", "version"], env));
  console.log(runner(["kubectl", "version", "--client"], env));
  return env;
}

export function state(deployment: any, pods: any, slices: any, service: any): ClusterSnapshot {
  const spec = deployment.spec;
  const status = deployment.status ?? {};
  const current = (status.observedGeneration ?? 0) >= deployment.metadata.generation;
  const live: Record<string, PodSummary> = {};
  for (const pod of pods.items) {
    if (pod.metadata?.deletionTimestamp) continue;
    const ps = pod.status ?? {};
    const container = pod.spec.containers[0];
    live[pod.metadata.name] = {
      phase: ps.phase,
      ready: (ps.conditions ?? []).some((c: any) => c.type === "Ready" && c.status === "True"),
      probe: container.readinessProbe.httpGet.path,
    };
  }
  const destSet = new Set<string>();
  for (const sl of slices.items) {
    for (const e of sl.endpoints ?? []) {
      if (e.conditions?.ready !== false && !e.conditions?.terminating) {
        destSet.add(e.targetRef?.name ?? "?");
      }
    }
  }
  return {
    current,
    ready: status.readyReplicas ?? 0,
    available: status.availableReplicas ?? 0,
    updated: status.updatedReplicas ?? 0,
    desired: spec.replicas,
    selector: service.spec.selector?.app,
    revision: deployment.metadata?.annotations?.["deployment.kubernetes.io/revision"],
    template: spec.template.spec.containers[0].readinessProbe.httpGet.path,
    destinations: [...destSet].sort(),
    pods: live,
  };
}

export function matches(
  stage: string,
  s: ClusterSnapshot,
  checks: Record<string, ProbeCheck>,
): boolean {
  const healthy = new Set(
    Object.entries(s.pods)
      .filter(([, d]) => d.ready && d.probe === "/ready")
      .map(([p]) => p),
  );
  const broken = new Set(
    Object.entries(s.pods)
      .filter(([, d]) => !d.ready && d.phase === "Running" && d.probe === "/missing")
      .map(([p]) => p),
  );
  if (!s.current || s.desired !== 2 || s.ready !== 2 || s.available !== 2) return false;
  if (healthy.size !== 2 || checks.local?.status !== 200) return false;
  const route = checks.route ?? {};
  const routed = route.status === 200 && route.pod !== undefined && healthy.has(route.pod);
  if (stage === "broken-route") {
    return (
      s.selector === "missing" &&
      s.destinations.length === 0 &&
      s.updated === 2 &&
      s.template === "/ready" &&
      Object.keys(s.pods).length === 2 &&
      ["ConnectionRefusedError", "TimeoutError", "ConnectionResetError"].includes(route.transport ?? "")
    );
  }
  const destMatch =
    s.destinations.length === healthy.size && s.destinations.every((d) => healthy.has(d));
  if (s.selector !== "lab-api" || !destMatch || !routed) return false;
  if (stage === "broken-probe") {
    const probe = checks.new_probe ?? {};
    return (
      s.template === "/missing" &&
      s.updated === 1 &&
      broken.size === 1 &&
      probe.status === 404 &&
      probe.pod !== undefined &&
      broken.has(probe.pod)
    );
  }
  return (
    ["baseline", "undo", "repaired"].includes(stage) &&
    s.template === "/ready" &&
    s.updated === 2 &&
    Object.keys(s.pods).length === 2
  );
}

export class Drill {
  readonly cfg: string;
  readonly env: NodeJS.ProcessEnv;
  readonly name: string;
  runner: (argv: string[], env: NodeJS.ProcessEnv, timeoutMs?: number) => string = defaultRun;
  sleepFn: (ms: number) => void = (ms) => {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  };
  snapshotFn?: () => ClusterSnapshot;
  probeFn?: (pod: string, host: string, port: string, reqPath: string) => ProbeCheck;
  eventsFn?: () => void;
  exerciseFn?: () => void;
  logFn?: (event: string, details: Record<string, unknown>) => void;

  constructor(env: NodeJS.ProcessEnv, root: string, name: string) {
    this.name = name;
    this.cfg = path.join(root, "config");
    this.env = { ...env, KUBECONFIG: this.cfg };
  }

  log(event: string, details: Record<string, unknown> = {}): void {
    if (this.logFn) {
      this.logFn(event, details);
    } else if (event !== "sample") {
      console.log(event, details);
    }
  }

  k(args: string[], timeoutMs = 35_000): string {
    return this.runner(
      ["kubectl", "--kubeconfig", this.cfg, "--context", `kind-${this.name}`, "--namespace", NS, ...args],
      this.env,
      timeoutMs,
    );
  }

  getJson(args: string[]): any {
    return JSON.parse(this.k(["get", ...args, "-o", "json"]));
  }

  snapshot(): ClusterSnapshot {
    if (this.snapshotFn) return this.snapshotFn();
    return state(
      this.getJson(["deployment", "api"]),
      this.getJson(["pods", "-l", "app=lab-api"]),
      this.getJson(["endpointslices", "-l", "kubernetes.io/service-name=api"]),
      this.getJson(["service", "api"]),
    );
  }

  probe(pod: string, host: string, port: string, reqPath: string): ProbeCheck {
    if (this.probeFn) return this.probeFn(pod, host, port, reqPath);
    const out = this.k(["exec", pod, "--", "node", "-e", `console.log("{}")`, host, port, reqPath]);
    return JSON.parse(out);
  }

  wait(stage: string, deadlineSec = 100): ClusterSnapshot {
    const end = Date.now() + deadlineSec * 1000;
    let streak = 0;
    let last: ClusterSnapshot | null = null;
    while (Date.now() < end) {
      const checks: Record<string, ProbeCheck> = {};
      let ok = false;
      try {
        last = this.snapshot();
        const ready = Object.entries(last.pods)
          .filter(([, d]) => d.ready)
          .map(([p]) => p);
        if (ready.length > 0) {
          checks.local = this.probe(ready[0], "127.0.0.1", "8080", "/");
          checks.route = this.probe(ready[0], "api", "80", "/");
        }
        if (stage === "broken-probe") {
          for (const [p, d] of Object.entries(last.pods)) {
            if (d.probe === "/missing" && d.phase === "Running") {
              checks.new_probe = this.probe(p, "127.0.0.1", "8080", "/missing");
            }
          }
        }
        ok = matches(stage, last, checks);
        this.log("sample", { stage, state: last, checks, matched: ok });
      } catch (err) {
        if (err instanceof Failure || err instanceof SyntaxError) {
          this.log("sample", { stage, observation_error: err.constructor.name, matched: false });
          ok = false;
        } else {
          throw err;
        }
      }
      streak = ok ? streak + 1 : 0;
      if (streak >= 2) {
        this.log("verified", { stage, consecutive: streak });
        return last!;
      }
      this.sleepFn(2000);
    }
    throw new Failure(`Could not verify ${stage}. Last state ${JSON.stringify(last)}`);
  }

  events(): void {
    if (this.eventsFn) {
      this.eventsFn();
      return;
    }
    const data = this.getJson(["events"]);
    this.log("events", { count: (data.items ?? []).length });
  }

  exercise(): void {
    if (this.exerciseFn) {
      this.exerciseFn();
      return;
    }
    this.k(["create", "namespace", NS]);
    this.k(["apply", "--dry-run=server", "-f", MANIFEST]);
    this.k(["apply", "-f", MANIFEST]);
    this.k(["rollout", "status", "deployment/api", "--timeout=180s"], 200_000);
    const rev = this.wait("baseline").revision;
    if (!rev || !/^\d+$/.test(rev)) throw new Failure("Missing known-good Deployment revision.");
    this.log("inject", { fault: "broken-probe" });
    this.k([
      "patch",
      "deployment",
      "api",
      "--type=json",
      "-p",
      '[{"op":"replace","path":"/spec/template/spec/containers/0/readinessProbe/httpGet/path","value":"/missing"}]',
    ]);
    this.wait("broken-probe");
    this.events();
    this.k(["rollout", "undo", "deployment/api", `--to-revision=${rev}`]);
    this.wait("undo");
    this.k(["patch", "service", "api", "--type=merge", "-p", '{"spec":{"selector":{"app":"missing"}}}']);
    this.wait("broken-route");
    this.k(["apply", "-f", MANIFEST]);
    this.wait("repaired");
  }

  execute(): void {
    const clusters = () => this.runner(["kind", "get", "clusters"], this.env).split(/\r?\n/).filter(Boolean);
    if (clusters().includes(this.name)) throw new Failure("Unexpected name collision. No cluster changed.");
    this.log("create", { cluster: this.name });
    try {
      this.runner(
        ["kind", "create", "cluster", "--name", this.name, "--kubeconfig", this.cfg, "--wait", "120s"],
        this.env,
        360_000,
      );
      this.exercise();
    } catch (err) {
      this.log("incomplete");
      try {
        this.events();
      } catch {}
      throw err;
    } finally {
      this.runner(["kind", "delete", "cluster", "--name", this.name], this.env, 180_000);
      if (clusters().includes(this.name)) throw new Failure("The disposable cluster is still listed.");
      this.log("removed", { cluster: this.name });
    }
    this.log("passed");
  }
}

if (import.meta.main) {
  const preflight = process.argv.includes("--preflight");
  try {
    const env = localEnv();
    if (preflight) {
      console.log("Local CLI checks passed. Image availability, admission and cluster readiness remain unverified.");
      process.exit(0);
    }
    const name = "sd-rehearsal-" + crypto.randomBytes(6).toString("hex");
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "k8s-lab-"));
    try {
      new Drill(env, root, name).execute();
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  } catch (err: any) {
    console.error("Stopped.", err.message || "Interrupted.");
    process.exit(1);
  }
}
