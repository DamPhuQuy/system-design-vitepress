
<a id="sec-25-6"></a>

### 25.6. Protect the workload and its delivery path

Separate the human operator, delivery identity, runtime ServiceAccount and application user. A successful API authorization for the deployment identity says nothing about whether a student may read a paper.

- **API permissions.** Grant narrow roles by namespace and verb. Test allowed and denied actions with the actual identity. Treat permission to create Pods, execute commands or change workload templates as sensitive. It can provide indirect access to mounted credentials or powerful ServiceAccounts. Disable automatic token mounting when the workload has no Kubernetes API calls.
- **Process privileges.** Run as non-root, drop unnecessary capabilities, disallow privilege escalation, use an appropriate seccomp profile and make the root filesystem read-only when possible. Test temporary files, certificates and crash diagnostics under those settings. Admission policy can enforce a baseline.
- **Traffic.** A namespace groups names and policy scope. Check isolation explicitly. With a supporting network plugin, start a test namespace with default deny and add the required ingress and egress, including DNS and telemetry. Applicable allow rules combine. Both sides must permit a connection when each direction is isolated. Test an allowed path and a denied one. Merely accepting a NetworkPolicy object cannot establish enforcement.
- **Configuration.** Use ConfigMaps for nonsecret settings. Secret data encoded as base64 remains readable. Restrict access, protect storage and backups, rotate credentials and keep values out of images, source control and diagnostics. Prefer scoped, short-lived workload credentials where supported.
- **Change propagation.** Environment values generally require container replacement. Mounted configuration can update asynchronously and the process must reload it. A `subPath` mount does not receive those projected updates. Test old and new readers during rotation. Versioned configuration references make the intended revision easier to recover.
- **Artifact identity.** Record the source revision, tested image digest, rendered configuration and runtime image ID. Promote the tested artifact. A mutable tag can resolve differently after rescheduling. Verify provenance and apply admission rules appropriate to the environment.

Read [RBAC practice](https://kubernetes.io/docs/concepts/security/rbac-good-practices/), [Pod Security Standards](https://kubernetes.io/docs/concepts/security/pod-security-standards/), [NetworkPolicy](https://kubernetes.io/docs/concepts/services-networking/network-policies/), [Secrets](https://kubernetes.io/docs/concepts/configuration/secret/) and [ConfigMaps](https://kubernetes.io/docs/concepts/configuration/configmap/).
