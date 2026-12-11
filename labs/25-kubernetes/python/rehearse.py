"""Exercise the two faults in section 25.7 against a new local kind cluster."""
import argparse
import datetime as dt
import json
import os
from pathlib import Path
import secrets
import shutil
import signal
import subprocess
import sys
import tempfile
import time

MANIFEST = Path(__file__).resolve().parent.parent / "api.yaml"
NS = "practice"
CLIENT = r"""
import http.client, json, socket, sys
host, port, path = sys.argv[1:]
# A DNS failure is a separate diagnosis. Resolve before testing the data path.
socket.getaddrinfo(host, int(port), type=socket.SOCK_STREAM)
conn = http.client.HTTPConnection(host, int(port), timeout=3)
try:
    conn.request("GET", path)
    reply = conn.getresponse()
    print(json.dumps(dict(status=reply.status, pod=reply.read(256).decode().strip())))
except (ConnectionRefusedError, TimeoutError, ConnectionResetError) as exc:
    print(json.dumps(dict(transport=type(exc).__name__)))
finally:
    conn.close()
"""


class Failure(RuntimeError):
    pass


def run(argv, env, timeout=35):
    try:
        p = subprocess.run(argv, env=env, text=True, capture_output=True, timeout=timeout)
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise Failure(f"{argv[0]} could not finish ({exc})") from exc
    if p.returncode:
        detail = (p.stderr or p.stdout).strip()[-900:]
        raise Failure(f"{' '.join(argv[:3])} exited {p.returncode}. {detail}")
    return p.stdout.strip()


def local_env():
    missing = [cmd for cmd in ("docker", "kind", "kubectl") if not shutil.which(cmd)]
    if missing:
        raise Failure("Missing " + ", ".join(missing) + ". See 25-kubernetes/README.md for prerequisites.")
    env = dict(os.environ, KIND_EXPERIMENTAL_PROVIDER="docker")
    host = env.get("DOCKER_HOST")
    if env.get("DOCKER_CONTEXT") or not host:
        host = run(["docker", "context", "inspect", "--format",
                    "{{.Endpoints.docker.Host}}"], env)
    if not host.startswith("unix:///"):
        raise Failure("Select a local Docker Unix socket for this disposable lab.")
    env.pop("DOCKER_CONTEXT", None)
    env["DOCKER_HOST"] = host
    if not MANIFEST.is_file():
        raise Failure(f"Missing {MANIFEST}")
    print("Docker", run(["docker", "version", "--format", "{{.Server.Version}}"], env))
    print(run(["kind", "version"], env))
    print(run(["kubectl", "version", "--client"], env))
    return env


def state(deployment, pods, slices, service):
    spec, status = deployment["spec"], deployment.get("status", {})
    current = status.get("observedGeneration", 0) >= deployment["metadata"]["generation"]
    live = {}
    for pod in pods["items"]:
        if pod["metadata"].get("deletionTimestamp"):
            continue
        ps = pod.get("status", {})
        container = pod["spec"]["containers"][0]
        live[pod["metadata"]["name"]] = {
            "phase": ps.get("phase"),
            "ready": any(c["type"] == "Ready" and c["status"] == "True"
                         for c in ps.get("conditions", [])),
            "probe": container["readinessProbe"]["httpGet"]["path"],
            "imageIDs": [c.get("imageID") for c in ps.get("containerStatuses", [])],
        }
    destinations = {
        e.get("targetRef", {}).get("name", "?")
        for sl in slices["items"] for e in sl.get("endpoints", [])
        if e.get("conditions", {}).get("ready") is not False
        and not e.get("conditions", {}).get("terminating", False)
    }
    return dict(current=current, ready=status.get("readyReplicas", 0),
                available=status.get("availableReplicas", 0),
                updated=status.get("updatedReplicas", 0),
                desired=spec["replicas"], selector=service["spec"]["selector"].get("app"),
                revision=deployment["metadata"].get("annotations", {}).get(
                    "deployment.kubernetes.io/revision"),
                template=spec["template"]["spec"]["containers"][0]["readinessProbe"]["httpGet"]["path"],
                destinations=sorted(destinations), pods=live)


def matches(stage, snapshot, checks):
    s = snapshot
    healthy = {p for p, d in s["pods"].items() if d["ready"] and d["probe"] == "/ready"}
    broken = {p for p, d in s["pods"].items() if not d["ready"]
              and d["phase"] == "Running" and d["probe"] == "/missing"}
    if not s["current"] or (s["desired"], s["ready"], s["available"]) != (2, 2, 2):
        return False
    if len(healthy) != 2 or checks.get("local", {}).get("status") != 200:
        return False
    route = checks.get("route", {})
    routed = route.get("status") == 200 and route.get("pod") in healthy
    if stage == "broken-route":
        return (s["selector"] == "missing" and not s["destinations"]
                and s["updated"] == 2 and s["template"] == "/ready"
                and len(s["pods"]) == 2 and route.get("transport") in
                {"ConnectionRefusedError", "TimeoutError", "ConnectionResetError"})
    if s["selector"] != "lab-api" or set(s["destinations"]) != healthy or not routed:
        return False
    if stage == "broken-probe":
        probe = checks.get("new_probe", {})
        return (s["template"] == "/missing" and s["updated"] == 1 and len(broken) == 1
                and probe.get("status") == 404 and probe.get("pod") in broken)
    return (stage in {"baseline", "undo", "repaired"} and s["template"] == "/ready"
            and s["updated"] == 2 and len(s["pods"]) == 2)


class Drill:
    def __init__(self, env, root, stream, name):
        self.name = name
        self.cfg = str(Path(root) / "config")
        self.env = dict(env, KUBECONFIG=self.cfg)
        self.stream = stream
        self.start = time.monotonic()

    def log(self, event, **details):
        row = dict(utc=dt.datetime.now(dt.timezone.utc).isoformat(),
                   seconds=round(time.monotonic()-self.start, 3), event=event, **details)
        self.stream.write(json.dumps(row, sort_keys=True) + "\n")
        self.stream.flush()
        if event != "sample":
            print(event, details, flush=True)

    def k(self, *args, timeout=35):
        return run(["kubectl", "--kubeconfig", self.cfg, "--context", "kind-"+self.name,
                    "--namespace", NS, *args], self.env, timeout)

    def get(self, *args):
        return json.loads(self.k("get", *args, "-o", "json"))

    def snapshot(self):
        return state(self.get("deployment", "api"), self.get("pods", "-l", "app=lab-api"),
                     self.get("endpointslices", "-l", "kubernetes.io/service-name=api"),
                     self.get("service", "api"))

    def probe(self, pod, host, port, path):
        return json.loads(self.k("exec", pod, "--", "python3", "-c", CLIENT, host, port, path))

    def wait(self, stage, deadline=100):
        end = time.monotonic() + deadline
        streak = 0
        last = {}
        while time.monotonic() < end:
            checks = {}
            try:
                last = self.snapshot()
                ready = [p for p, d in last["pods"].items() if d["ready"]]
                if ready:
                    checks["local"] = self.probe(ready[0], "127.0.0.1", "8080", "/")
                    checks["route"] = self.probe(ready[0], "api", "80", "/")
                if stage == "broken-probe":
                    for p, d in last["pods"].items():
                        if d["probe"] == "/missing" and d["phase"] == "Running":
                            checks["new_probe"] = self.probe(p, "127.0.0.1", "8080", "/missing")
                ok = matches(stage, last, checks)
                self.log("sample", stage=stage, state=last, checks=checks, matched=ok)
            except (Failure, json.JSONDecodeError) as exc:
                # An exec, discovery or DNS error is missing evidence, never a successful fault.
                print("Retrying observation.", str(exc), file=sys.stderr)
                self.log("sample", stage=stage, observation_error=type(exc).__name__, matched=False)
                ok = False
            streak = streak + 1 if ok else 0
            if streak >= 2:
                self.log("verified", stage=stage, consecutive=streak)
                return last
            time.sleep(2)
        raise Failure(f"Could not verify {stage}. Inspect the last samples and events. Last state {last}")

    def events(self):
        data = self.get("events")
        # Discard arbitrary event messages and retain only nonsecret classification.
        self.log("events", observations=[
            dict(reason=e.get("reason"), count=e.get("count", 1),
                 object=e.get("involvedObject", {}).get("name"),
                 readiness404=("eadiness probe failed" in e.get("message", "")
                               and "404" in e.get("message", "")))
            for e in data["items"] if e.get("type") == "Warning"])

    def rollout(self):
        self.k("rollout", "status", "deployment/api", "--timeout=180s", timeout=200)

    def exercise(self):
        self.k("create", "namespace", NS)
        self.k("apply", "--dry-run=server", "-f", str(MANIFEST))
        self.k("apply", "-f", str(MANIFEST))
        self.rollout()
        revision = self.wait("baseline")["revision"]
        if not revision or not revision.isdigit():
            raise Failure("Missing known-good Deployment revision.")
        self.log("inject", fault="broken-probe")
        self.k("patch", "deployment", "api", "--type=json", "-p",
               '[{"op":"replace","path":"/spec/template/spec/containers/0/readinessProbe/httpGet/path","value":"/missing"}]')
        self.wait("broken-probe")
        self.events()
        self.log("repair", action="undo", revision=revision)
        self.k("rollout", "undo", "deployment/api", "--to-revision="+revision)
        self.rollout()
        self.wait("undo")
        self.log("inject", fault="broken-route")
        self.k("patch", "service", "api", "--type=merge", "-p",
               '{"spec":{"selector":{"app":"missing"}}}')
        self.rollout()
        self.wait("broken-route")
        self.log("repair", action="restore Service selector")
        self.k("apply", "-f", str(MANIFEST))
        self.rollout()
        self.wait("repaired")

    def execute(self):
        def clusters():
            return run(["kind", "get", "clusters"], self.env).splitlines()
        if self.name in clusters():
            raise Failure("Unexpected name collision. No cluster changed.")
        self.log("create", cluster=self.name)
        try:
            run(["kind", "create", "cluster", "--name", self.name, "--kubeconfig", self.cfg,
                 "--wait", "120s"], self.env, timeout=360)
            self.exercise()
        except BaseException:
            self.log("incomplete")
            try:
                self.events()
            except Exception:
                pass
            raise
        finally:
            # The private kubeconfig also isolates kind's context removal on delete.
            try:
                run(["kind", "delete", "cluster", "--name", self.name], self.env, timeout=180)
                if self.name in clusters():
                    raise Failure("The disposable cluster is still listed.")
                self.log("removed", cluster=self.name)
            except BaseException:
                print("Cleanup incomplete. Check the same local Docker engine for", self.name,
                      "and follow README.md.", file=sys.stderr)
                raise
        self.log("passed")


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--preflight", action="store_true", help="check prerequisites without creating anything")
    p.add_argument("--evidence-dir", type=Path, default=Path.cwd(), help="existing output folder")
    args = p.parse_args()
    if sys.version_info < (3, 11):
        raise Failure("Python 3.11 or later is required.")
    env = local_env()
    if args.preflight:
        print("Local CLI checks passed. Image availability, admission and cluster readiness remain unverified.")
        return
    name = "sd-rehearsal-" + secrets.token_hex(6)
    path = args.evidence_dir.resolve() / (name + ".jsonl")
    print("Evidence", path, flush=True)
    def interrupt(*_):
        raise KeyboardInterrupt
    signal.signal(signal.SIGTERM, interrupt)
    with path.open("x", encoding="utf-8") as stream, tempfile.TemporaryDirectory() as root:
        Drill(env, root, stream, name).execute()


if __name__ == "__main__":
    try:
        main()
    except (Failure, OSError, ValueError, KeyboardInterrupt) as exc:
        print("Stopped.", str(exc) or "Interrupted.", file=sys.stderr)
        sys.exit(1)
