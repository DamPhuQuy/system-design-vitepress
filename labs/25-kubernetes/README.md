# Rehearse a failed rollout and a broken Service

Use section 25.7 for the manual version. Before running this automated version, predict the number of ready Pods and the result of a client request during each fault. The two failures need different repairs.

Run these commands from the root of the extracted lab pack. The offline test needs Python 3.11+ and a free loopback port. Inspect the supplied manifest before running it. The test executes its small Python handler locally.

```sh
python3 25-kubernetes/test_offline.py
python3 25-kubernetes/rehearse.py --preflight
python3 25-kubernetes/rehearse.py
```

The last two commands require [kind](https://kind.sigs.k8s.io/docs/user/quick-start/), a compatible [kubectl](https://kubernetes.io/docs/tasks/tools/) and a working local Docker engine on a Unix socket. Use a trusted development machine with room for a single-node cluster and a surge Pod. Confirm that your Docker socket leads to your own local engine. The tool refuses TCP and SSH endpoints. Preflight checks CLI presence, Docker server access, versions and the manifest path. It creates no cluster. Image pulls need access to the kind node image and the Python image, or a prepared local mirror.

The final command creates a randomly named disposable cluster and a private temporary kubeconfig. All workload commands select its context explicitly. The lab uses a cluster-internal Service and publishes no application port to the host. Each run creates a new JSON Lines file in the current directory. Pass `--evidence-dir PATH` to use another existing directory. Keep the cluster name from the first record.

| Stage | Expected observation | What the runner checks |
|---|---|---|
| Baseline | Two healthy destinations | Current generation, available replicas, eligible EndpointSlice destinations and HTTP 200 from one of them |
| Broken readiness probe | The new Pod runs and its configured path returns 404. Old Pods still serve | One updated replica, two old ready replicas, a direct 404 on the new Pod and a working Service |
| Undo | The previous template serves again | Restore the recorded revision and repeat the baseline checks |
| Broken route | The Deployment remains ready while the Service has no eligible destination | Wrong selector, zero ready destinations, a healthy local listener and an observed connection failure after DNS resolution |
| Repaired | Requests through the Service succeed | Reapply the manifest and repeat the baseline checks |

Each stage requires two consecutive matching observations. A missing sample resets the streak. A failed kubectl command or DNS lookup cannot satisfy the transport failure check. The runner also records warning-event reasons, probe-failure hints and resolved image IDs when available. A direct 404 at the configured path supports the diagnosis. Check the kubelet warning events for corroboration. Event delivery and retention can vary.

## Read the evidence

Each sample records UTC, elapsed seconds, Pod readiness, the desired template, the selector, eligible destination names and observed HTTP results or an observation error. Snapshots combine separate calls and can catch a transition. Use injection, first divergent sample, repair and first sustained success to bracket delays. The sample timestamps are observation times. They cannot establish an exact instant of failure or prove uninterrupted service between samples.

A successful run exits zero and ends with a `passed` record after cleanup. Empty output, a failed preflight or a partial file leaves the live exercise unverified. Inspect stderr locally and review evidence before sharing it.

| Symptom | Next check |
|---|---|
| Cluster creation fails | Docker access, disk, memory, node image access and kind version |
| Rollout times out | Warning events, image availability, scheduling capacity for the surge Pod and readiness path |
| Missing sample | Distinguish Kubernetes API failure, Pod exec failure, cluster DNS failure and a failed application request |
| Correct destinations but failed call | Observe proxy convergence, Service port mapping, policy and the calling Pod's own connection |
| A stage cannot converge | Reproduce manually using the book's isolated setup. Inspect the live Pods, events and EndpointSlices before cleanup |

## Cleanup and limits

The runner attempts to remove only its named cluster on completion, errors, Ctrl+C and ordinary termination. A machine crash, forced kill or Docker outage can interrupt cleanup. If that happens, select the same Docker engine, run `kind get clusters`, match the exact name in your evidence and confirm that it belongs to your run. Substitute that name below. Use a temporary kubeconfig so cleanup cannot rewrite a normal context.

```sh
tmp=$(mktemp -d)
KUBECONFIG="$tmp/config" KIND_EXPERIMENTAL_PROVIDER=docker kind delete cluster --name YOUR_EXACT_REHEARSAL_NAME
kind get clusters
```

The offline suite tests evidence classification, collision protection, scoped cleanup and error handling using fixtures, then runs the real embedded HTTP handler and observer on loopback. All eight checks passed during preparation. Docker, kind and kubectl were unavailable there, so no live run is claimed. Even a successful single-node rehearsal leaves public gateways, external clients, multi-node failures, durable data and production access policy untested.
