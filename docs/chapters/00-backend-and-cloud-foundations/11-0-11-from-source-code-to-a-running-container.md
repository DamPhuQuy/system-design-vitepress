
<a id="sec-0-11"></a>

### 0.11. From source code to a running container

[Part 0](#sd-0) · [Contents](#contents)

You fixed a bug, pushed the commit and restarted the server. The bug is still there. Which revision did the build use? Which image did the server start? Which configuration did the process read? Which instance answered the request? Each question needs a different identifier.

#### Git, build inputs and artifacts

A Git commit identifies a project snapshot and records history through parent links. A branch is a movable name for a commit. Two engineers building from `main` an hour apart may build different programs. Even at the same commit they can get different results if one builds a modified working tree or resolves different dependencies.

Try these read-only commands in a repository.

```bash
git status --short
git diff
git diff --cached
git rev-parse HEAD
git log -1 --oneline
```

The working tree contains your files. The index holds the snapshot you are preparing to commit. By default `git diff` compares tracked working files with the index. `git diff --cached` compares the index with the current commit. Check status for untracked files too. Even a generated file ignored by Git can enter a container build. See [Pro Git on snapshots](https://git-scm.com/book/en/v2/Getting-Started-What-is-Git%3F).

A build turns inputs into a deliverable **artifact**. A Java service might ship a JAR with a compatible runtime in an image. A Python image might contain source, an interpreter, native libraries and installed packages. A registry stores images. Many running instances can use the same image with different settings.

| Release record | What to preserve | Failure it can explain |
|---|---|---|
| Source | Commit ID, clean checkout and build instructions | A fix never entered the build |
| Dependencies | Direct and transitive versions, lockfile or resolved manifest, checksums where available | An indirect package changed |
| Toolchain and target | Compiler or interpreter, build tool, base image digest, OS and CPU architecture | A native library works on a laptop but fails on the server |
| Artifact | Registry reference and content digest, plus platform where relevant | A tag moved or a host kept an old image |
| Deployment | Configuration revision, secret version references, schema revision and rollout time | Identical binaries behave differently |

A direct dependency is one your project declares. Its dependencies are transitive. A version range lets a resolver choose among releases. A lockfile records a resolution for the platforms it covers. Use the ecosystem's locked installation mode in CI and review lock changes. For Maven, pin plugin and dependency versions, use the wrapper to select Maven, inspect the resolved dependency tree and avoid mutable snapshots for releases. A wrapper alone cannot freeze repository contents.

Repeatable instructions let someone rerun an experiment. Reproducing a bit-for-bit artifact also requires control over timestamps, generated files, downloads and other inputs. Compare digests if that is your goal. For deployment, build once, test the image and promote that digest. A tag like `v3` helps people find it. A digest identifies a specific image manifest or platform index. It alone cannot establish who built the image or whether it is safe.

#### What a container shares with its host

On a typical VM, a hypervisor presents virtual hardware to a guest kernel. Guest processes make system calls to that kernel. Linux containers on one host share the host kernel. A runtime starts ordinary processes with a chosen filesystem view, isolation settings and permissions. On a non-Linux laptop, Linux containers commonly share a Linux VM supplied by the desktop runtime.

Namespaces can give processes separate views of process IDs, mounts and networking. Control groups account for resources and can limit CPU or memory. A container with no configured limit may compete for much of the host. A memory limit can lead to a process being killed. A CPU quota can make requests wait even with spare host cores. Several containers on one VPS still fail together if the VPS disappears.

Run under an unprivileged user where possible. Grant only necessary capabilities and avoid mounting the host Docker socket into applications. A process that can control a privileged daemon may gain control of the host. Use stronger isolation for untrusted workloads. Read [Docker's container overview](https://docs.docker.com/get-started/docker-concepts/the-basics/what-is-a-container/).

The main process determines a container's lifetime. When it exits, the container stops. Use the executable form of `CMD` so the program receives termination signals directly. A production server should stop accepting new work, finish or safely abandon pending operations and exit within its grace period. A restart policy can restart an exited process. It cannot repair a bad binary or guarantee completion of interrupted work.

#### Layers and mounts

An image describes a filesystem assembled from read-only layers along with runtime defaults. A container adds its own writable layer. A typical copy-on-write implementation copies a lower-layer file into that layer when modified. Editing the file in one container leaves the image and other containers unchanged. Stopping and starting the same container normally keeps the edit. Removing and replacing it loses the edit.

A build can reuse cached steps when inputs stay unchanged. Copy dependency manifests before frequently changing source if package installation is expensive. A multi-stage build can leave compilers in a build stage and copy only the executable and runtime requirements into the final stage. Deleting a secret in a later layer can leave its bytes in an earlier one. Restrict the [build context](https://docs.docker.com/build/concepts/context/) and use [build secret mounts](https://docs.docker.com/build/building/secrets/) for temporary credentials. See [Docker build practices](https://docs.docker.com/build/building/best-practices/).

| Storage | Lifetime and ownership | Typical use |
|---|---|---|
| Writable layer | Belongs to one container | Disposable files |
| Bind mount | Specific host path subject to host permissions | Local source or read-only configuration |
| Named volume | Docker manages storage independently of one container | Database files on a single host |
| Memory-backed temporary mount | Discarded when stopped, consumes memory and may use swap | Bounded scratch data |

A mount hides existing contents at the mount point while attached. Docker normally initializes a new empty named volume from files at that image path. A bind mount exposes the host directory instead. Check numeric ownership and permissions if a service suddenly cannot write. A local volume survives replacement of the container but can disappear with the host. See [volume semantics](https://docs.docker.com/engine/storage/volumes/).

#### Ports, configuration and credentials

A listening socket belongs to a network namespace. In the usual Compose bridge network, `127.0.0.1` inside a container refers to that container. A peer reaches an API by service name and container port, such as `http://api:8080`. The API must listen on an interface reachable by the peer. Binding to `0.0.0.0` inside the container listens on all its IPv4 interfaces.

Publishing `127.0.0.1:18080:8080` asks Docker to forward host loopback port 18080 to container port 8080. From the host use `http://127.0.0.1:18080`. Peers on the Compose network still use `api:8080`. An image's `EXPOSE` documents the intended port. Publishing controls host mapping. Omitting the host address can expose a port on external interfaces. Use a current engine and verify reachability and firewall behavior. Leave databases unpublished if only peers need them. See [Compose networking](https://docs.docker.com/compose/how-tos/networking/) and [port publishing](https://docs.docker.com/engine/network/port-publishing/).

Keep settings such as timeouts, addresses and log levels outside the image when they vary by deployment. Validate required values and units at startup. A project `.env` file can supply values for substitution in a Compose model. Values enter the container environment through mechanisms such as `environment` or `env_file`. Restarting reuses existing container settings. Recreate the service to apply a changed environment. A mounted file can change independently, but the program must reread it.

Restrict which services can read passwords, keys and tokens. A Compose secret can expose a file under `/run/secrets/` to selected services. The application must know how to read it. Protect the source file too. Prefer short-lived workload credentials where available. Keep secrets out of Git, layers, command history, diagnostics and build logs. Even rendered configuration can disclose values. If credentials leak, revoke or rotate them, update consumers and check access history. Removing a commit cannot invalidate copies. See [Compose secrets](https://docs.docker.com/compose/how-tos/use-secrets/).

#### Replace a service and predict what survives

Use a fresh directory, a current Docker Engine with the Compose plugin, a POSIX shell, curl and host Python 3 with SQLite for the restore drill. Keep ports 18080 and 18081 free. This service counts increments in SQLite. Its single-threaded Python development server has no authentication. Use synthetic data on an isolated local machine. Sending a POST twice increments twice.

Save `app.py`.

```python
import json
import os
import sqlite3
from contextlib import closing
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

root = Path(os.getenv("DATA_DIR", "./data"))
root.mkdir(parents=True, exist_ok=True)
db = root / "counter.db"
label = os.getenv("DISPLAY_NAME", "local")

def count(add=False):
    with closing(sqlite3.connect(db, timeout=1)) as c, c:
        if add:
            c.execute("UPDATE counter SET n = n + 1 WHERE id = 1")
        row = c.execute("SELECT n FROM counter WHERE id = 1").fetchone()
        if row is None:
            raise sqlite3.DatabaseError("missing counter")
        return row[0]

class Handler(BaseHTTPRequestHandler):
    def reply(self, status, obj):
        body = json.dumps(obj).encode() + b"\n"
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def handle_request(self):
        try:
            if self.command == "GET" and self.path == "/live":
                return self.reply(200, {"alive": True})
            if self.command == "GET" and self.path == "/ready":
                count()
                return self.reply(200, {"ready": True})
            if (self.command, self.path) in {("GET", "/"), ("POST", "/add")}:
                n = count(self.command == "POST")
                return self.reply(200, {"name": label, "count": n})
            self.reply(404, {"error": "unknown operation"})
        except sqlite3.Error as exc:
            self.log_error("database error %s", type(exc).__name__)
            self.reply(503, {"error": "database unavailable"})

    do_GET = handle_request
    do_POST = handle_request

if __name__ == "__main__":
    with closing(sqlite3.connect(db)) as c, c:
        c.execute("CREATE TABLE IF NOT EXISTS counter "
                  "(id INTEGER PRIMARY KEY, n INTEGER NOT NULL)")
        c.execute("INSERT OR IGNORE INTO counter VALUES (1, 0)")
    HTTPServer(("0.0.0.0", 8080), Handler).serve_forever()
```

The connection context commits on successful exit and rolls back on error. The outer `closing` releases the connection. The update commits before the response. A lost response therefore leaves the caller uncertain. Startup creates missing state for convenience. In a real service, silently initializing an empty database after a mount error could mask data loss.

Save `Dockerfile`. The floating Python tag simplifies the first run. For repeatable releases resolve and pin the reviewed base digest for your platform and record the resulting application image digest.

```dockerfile
FROM python:3.12-slim
WORKDIR /srv
RUN mkdir /state && chown 10001:10001 /state
COPY app.py /srv/app.py
USER 10001:10001
ENV DATA_DIR=/state
EXPOSE 8080
CMD ["python", "-u", "/srv/app.py"]
```

Save `.dockerignore` to restrict the build context.

```text
*
!app.py
!Dockerfile
```

Save `compose.yaml`. The health command runs inside the container. A failed HTTP status raises an exception and the command exits unsuccessfully.

```yaml
name: sd-counter-lab
services:
  api:
    build: .
    image: sd-counter-lab:local
    environment:
      DISPLAY_NAME: "${LAB_NAME:-first}"
    ports:
      - "127.0.0.1:18080:8080"
    volumes:
      - state:/state
    healthcheck:
      test:
        - CMD
        - python
        - -c
        - "import urllib.request as u; u.urlopen('http://127.0.0.1:8080/ready', timeout=1).close()"
      interval: 3s
      timeout: 2s
      retries: 3
      start_period: 3s
volumes:
  state:
```

Validate the model, build, start and wait for health. Reserve the lab names before running these commands. If they already belong to another project, choose new names for the Compose project, image and restore container throughout the exercise. A reused volume retains its previous count.

```bash
export LAB_NAME=first
docker compose config --quiet
docker compose up --build --wait
docker compose ps
curl -fsS http://127.0.0.1:18080/live
curl -fsS http://127.0.0.1:18080/ready
curl -fsS -X POST http://127.0.0.1:18080/add
docker compose logs --tail 20 api
```

With fresh storage the POST returns `{"name": "first", "count": 1}`. Run a temporary peer from the same image. Overriding the command prevents a second server from starting. The peer uses service DNS and the internal port. Compose run omits the service's published ports by default.

```bash
docker compose run --rm --no-deps api python -c \
  "import urllib.request as u; print(u.urlopen('http://api:8080/', timeout=2).read())"
docker compose exec -T api python -c \
  "from pathlib import Path; Path('/tmp/marker').write_text('here')"
export LAB_NAME=second
docker compose restart api
```

Wait for healthy status in `docker compose ps`. Predict the name, count and marker after each step.

```bash
curl -fsS http://127.0.0.1:18080/
docker compose exec -T api cat /tmp/marker
docker compose up --force-recreate --wait
curl -fsS http://127.0.0.1:18080/
docker compose exec -T api python -c \
  "from pathlib import Path; print(Path('/tmp/marker').exists())"
```

After restart, expect `first`, 1 and the marker. After replacement, expect `second`, 1 and `False`. The environment belongs to the container configuration, the counter lives on the volume and the marker lived in the old writable layer. Keep the service running for the restore drill in Section 0.12.

Liveness asks whether a process can respond. Readiness asks whether it should receive traffic. Here `/ready` proves one database read works. It cannot prove writes, free disk space or external access. A startup check can give a slow process time to initialize. Compose can wait for a dependency marked `service_healthy` at startup. Programs still need timeouts and recovery if that dependency fails later. Docker health status alone does not reroute traffic or trigger an ordinary process restart policy. See [Compose startup order](https://docs.docker.com/compose/how-tos/startup-order/) and [Compose up](https://docs.docker.com/reference/cli/docker/compose/up/).
