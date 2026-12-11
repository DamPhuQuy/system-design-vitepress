/** Offline checks for evidence classification and lifecycle guards in TypeScript. */
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { type ClusterSnapshot, Drill, Failure, type ProbeCheck, localEnv, matches, state } from "./rehearse.ts";

function makeSnap(): ClusterSnapshot {
  const deployment = {
    metadata: { generation: 2, annotations: { "deployment.kubernetes.io/revision": "1" } },
    status: { observedGeneration: 2, readyReplicas: 2, availableReplicas: 2, updatedReplicas: 2 },
    spec: {
      replicas: 2,
      template: { spec: { containers: [{ readinessProbe: { httpGet: { path: "/ready" } } }] } },
    },
  };
  const pods = {
    items: ["a", "b"].map((name) => ({
      metadata: { name },
      spec: deployment.spec.template.spec,
      status: { phase: "Running", conditions: [{ type: "Ready", status: "True" }] },
    })),
  };
  const slices = {
    items: ["a", "b"].map((name) => ({
      endpoints: [{ targetRef: { name }, conditions: { ready: true } }],
    })),
  };
  return state(deployment, pods, slices, { spec: { selector: { app: "lab-api" } } });
}

test("health requires all slices and current generation", () => {
  const s = makeSnap();
  const checks: Record<string, ProbeCheck> = { local: { status: 200 }, route: { status: 200, pod: "a" } };
  for (const stage of ["baseline", "undo", "repaired"]) {
    assert.ok(matches(stage, s, checks));
  }
  for (const bad of [{ current: false }, { destinations: ["a"] }, { updated: 1 }, { ready: 1 }]) {
    assert.ok(!matches("baseline", { ...s, ...bad }, checks));
  }
});

test("bad probe needs new pod 404 and old service", () => {
  const s = makeSnap();
  const checks: Record<string, ProbeCheck> = { local: { status: 200 }, route: { status: 200, pod: "a" } };
  s.updated = 1;
  s.template = "/missing";
  s.pods.c = { phase: "Running", ready: false, probe: "/missing" };
  assert.ok(!matches("broken-probe", s, checks));
  checks.new_probe = { status: 404, pod: "c" };
  assert.ok(matches("broken-probe", s, checks));
  checks.route = { status: 200, pod: "c" };
  assert.ok(!matches("broken-probe", s, checks));
});

test("bad route requires transport loss and healthy listener", () => {
  const s = makeSnap();
  s.selector = "missing";
  s.destinations = [];
  const checks: Record<string, ProbeCheck> = { local: { status: 200 }, route: {} };
  for (const bad of [{}, { status: 404 }, { transport: "DNSFailure" }, { status: 200, pod: "a" }]) {
    checks.route = bad;
    assert.ok(!matches("broken-route", s, checks));
  }
  checks.route = { transport: "ConnectionRefusedError" };
  assert.ok(matches("broken-route", s, checks));
  checks.local = { status: 404 };
  assert.ok(!matches("broken-route", s, checks));
});

test("interrupted observation resets streak", () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "ts-k8s-"));
  try {
    const s = makeSnap();
    const d = new Drill({}, temp, "unique");
    d.logFn = () => {};
    d.sleepFn = () => {};
    let calls = 0;
    const seq: Array<ClusterSnapshot | Error> = [
      s,
      new Failure("simulated transient exec failure"),
      s,
      s,
    ];
    d.snapshotFn = () => {
      const item = seq[calls++];
      if (item instanceof Error) throw item;
      return item;
    };
    d.probeFn = () => ({ status: 200, pod: "a" });
    d.wait("baseline");
    assert.equal(calls, 4);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

test("collision leaves cluster untouched", () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "ts-k8s-"));
  try {
    const d = new Drill({}, temp, "unique");
    d.logFn = () => {};
    let count = 0;
    d.runner = () => {
      count++;
      return "unique";
    };
    assert.throws(() => d.execute(), Failure);
    assert.equal(count, 1);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

test("fault triggers scoped cleanup", () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "ts-k8s-"));
  try {
    const d = new Drill({}, temp, "unique");
    d.logFn = () => {};
    d.eventsFn = () => {};
    d.exerciseFn = () => {
      throw new Failure("injected");
    };
    const calls: Array<{ argv: string[]; env: NodeJS.ProcessEnv }> = [];
    d.runner = (argv, env) => {
      calls.push({ argv, env });
      return "";
    };
    assert.throws(() => d.execute(), Failure);
    assert.deepEqual(calls[calls.length - 2].argv, ["kind", "delete", "cluster", "--name", "unique"]);
    assert.ok(calls.every((c) => c.env.KUBECONFIG === d.cfg));
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

test("remote docker refused", () => {
  assert.throws(
    () => localEnv({ DOCKER_HOST: "tcp://example.invalid" }, () => "/fake"),
    Failure,
  );
});

test("local http observer and manifest handler", async () => {
  const server = http.createServer((req, res) => {
    const status = req.url === "/" || req.url === "/ready" ? 200 : 404;
    const body = Buffer.from(os.hostname() + "\n");
    res.writeHead(status, { "Content-Length": body.length });
    res.end(body);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as any).port as number;

  const call = (p: string): Promise<ProbeCheck> =>
    new Promise((resolve) => {
      const req = http.request({ host: "127.0.0.1", port, path: p, method: "GET" }, (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () =>
          resolve({ status: res.statusCode, pod: Buffer.concat(chunks).toString("utf8").trim() }),
        );
      });
      req.on("error", (err: any) => resolve({ transport: err.code || err.name }));
      req.end();
    });

  try {
    for (const [reqPath, status] of [
      ["/", 200],
      ["/ready", 200],
      ["/missing", 404],
    ] as const) {
      assert.deepEqual(await call(reqPath), { status, pod: os.hostname() });
    }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
  const closed = await call("/");
  assert.ok("transport" in closed);
});
