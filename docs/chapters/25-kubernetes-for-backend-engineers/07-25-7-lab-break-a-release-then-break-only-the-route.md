
<a id="sec-25-7"></a>

### 25.7. Lab. Break a release, then break only the route

**Automated route.** From the companion root, run `python3 25-kubernetes/test_offline.py` to check how the observer classifies evidence. Run `python3 25-kubernetes/rehearse.py --preflight` to check local Docker, kind and kubectl. The full command, `python3 25-kubernetes/rehearse.py`, creates a new isolated cluster, injects both faults below, checks repairs and attempts to remove its cluster. Review the JSON Lines evidence and verify cleanup. Preflight and simulated observations leave the live result open. Use the README for interrupted cleanup.

**Manual route.** Use this alternative to inspect the cluster between actions.

Use a disposable local [kind cluster](https://kind.sigs.k8s.io/docs/user/quick-start/), a supported local container engine, Bash and a compatible `kubectl`. Image pulls require network access or a prepared mirror. Run the commands in one shell. Reserve a new working directory. Stop on setup errors. The commands use a dedicated kubeconfig and a fresh cluster name. Keep those variables for cleanup. Never substitute a shared cluster.

Predict the number of ready Pods, the rollout result and the client result for each fault before applying it. The HTTP process below only identifies its Pod and serves two paths. It has no authentication or durable state. Keep it internal. The public Python tag makes the example easy to start. Record the resolved digest for a repeatable rerun.

```bash
lab=$(mktemp -d)
cd "$lab"
name="sd-lab-$(date +%s)-$$"
cfg="$lab/kubeconfig"
kind create cluster --name "$name" --kubeconfig "$cfg" --wait 120s
k() { kubectl --kubeconfig "$cfg" --context "kind-$name" -n practice "$@"; }
k get nodes
k create namespace practice
```

Save this as `api.yaml` in that directory.

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: api
spec:
  replicas: 2
  progressDeadlineSeconds: 120
  strategy:
    type: RollingUpdate
    rollingUpdate:
      maxSurge: 1
      maxUnavailable: 0
  selector:
    matchLabels:
      app: lab-api
  template:
    metadata:
      labels:
        app: lab-api
    spec:
      automountServiceAccountToken: false
      securityContext:
        runAsNonRoot: true
        runAsUser: 10001
        runAsGroup: 10001
        seccompProfile:
          type: RuntimeDefault
      containers:
        - name: web
          image: python:3.12-alpine
          command: ["python3", "-B", "-u", "-c"]
          args:
            - |
              import socket
              from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
              class API(BaseHTTPRequestHandler):
                  def do_GET(self):
                      status = 200 if self.path in ("/", "/ready") else 404
                      body = (socket.gethostname() + "\n").encode()
                      self.send_response(status)
                      self.send_header("Content-Length", str(len(body)))
                      self.end_headers()
                      self.wfile.write(body)
              ThreadingHTTPServer(("0.0.0.0", 8080), API).serve_forever()
          ports:
            - name: http
              containerPort: 8080
          readinessProbe:
            httpGet:
              path: /ready
              port: http
            periodSeconds: 2
            timeoutSeconds: 1
            failureThreshold: 2
          resources:
            requests:
              cpu: 50m
              memory: 48Mi
            limits:
              cpu: 250m
              memory: 128Mi
          securityContext:
            allowPrivilegeEscalation: false
            readOnlyRootFilesystem: true
            capabilities:
              drop: ["ALL"]
---
apiVersion: v1
kind: Service
metadata:
  name: api
spec:
  selector:
    app: lab-api
  ports:
    - port: 80
      targetPort: http
```

#### Establish a control

```bash
k apply --dry-run=server -f api.yaml
k apply -f api.yaml
k rollout status deployment/api --timeout=180s
k get deploy,rs,pods,svc -o wide
k get endpointslices -l kubernetes.io/service-name=api -o yaml
k get pods -o custom-columns=NAME:.metadata.name,IMAGE:.status.containerStatuses[0].imageID
rev=$(k get deploy api -o jsonpath='{.metadata.annotations.deployment\.kubernetes\.io/revision}')
echo "Known good revision $rev"
call() {
  k exec deployment/api -- python3 -c '
import sys, urllib.request
with urllib.request.urlopen(sys.argv[1], timeout=3) as r:
    print(r.status, r.read().decode().strip())' "$1"
}
call http://api/
```

Wait for the first successful call and two ready destinations. Save their names and the known good revision. The client runs inside an API Pod and uses cluster DNS. Its permissions and network policy can differ from an external user's. There is no public gateway in this exercise.

#### Fault 1. Replace the readiness path with a missing path

```bash
k patch deployment api --type=json -p='[{"op":"replace","path":"/spec/template/spec/containers/0/readinessProbe/httpGet/path","value":"/missing"}]'
k rollout status deployment/api --timeout=20s
```

Expect the status command to fail or time out. Continue deliberately. A client timeout alone cannot distinguish failed readiness from a slow image pull. Collect evidence.

```bash
k get rs,pods -o wide
k describe deployment api
k describe pods -l app=lab-api
k get endpointslices -l kubernetes.io/service-name=api -o yaml
call http://api/
```

With space for the surge Pod, expect two old ready Pods and one new running but unready Pod. Look for 404 probe failures. The healthy old Pods can still answer. A readiness failure alone leaves the new process running. With insufficient placement capacity, expect a scheduling problem instead. Record which occurred. The 20-second CLI wait is shorter than the Deployment progress deadline.

```bash
k rollout history deployment/api
k rollout undo deployment/api --to-revision="$rev"
k rollout status deployment/api --timeout=120s
call http://api/
```

Check the restored template and revision history. Undo creates a rollout of an earlier template. It cannot rewind an external configuration change, a database migration or a sent message.

#### Fault 2. Point the Service at a label no Pod has

```bash
k patch service api --type=merge -p '{"spec":{"selector":{"app":"missing"}}}'
k get svc api -o yaml
k get pods --show-labels
k get endpointslices -l kubernetes.io/service-name=api -o yaml
k rollout status deployment/api --timeout=20s
call http://127.0.0.1:8080/
call http://api/
```

Allow time for endpoint changes to propagate. Repeat the final calls and inspect all slices. The last call should eventually fail, while the local listener and Deployment remain healthy. A refused connection and a timeout are both possible. A rollback of the Deployment would leave the faulty Service untouched.

Restore the declarative configuration and verify the real client path.

```bash
k apply -f api.yaml
k get endpointslices -l kubernetes.io/service-name=api -o wide
call http://api/
```

Repeat until two eligible endpoints return and the call succeeds, or stop at your diagnosis deadline and explain the outstanding evidence. For a stronger exercise, run a client loop in a second shell with the same dedicated context and record the time from fault injection to first failure and from repair to sustained success. Include missing samples.

#### Clean up

Delete only the disposable cluster you created. Keep your evidence. Treat the dedicated kubeconfig as sensitive and exclude it from reports. The command below also uses that file for context cleanup.

```bash
printf 'Disposable cluster: %s\n' "$name"
KUBECONFIG="$cfg" kind delete cluster --name "$name"
kind get clusters
```

A single-node result leaves host loss, multi-zone placement, provider routing, persistent storage recovery and policy enforcement open. Rerun a representative client on an approved test environment before promising any of them.
