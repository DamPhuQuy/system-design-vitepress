
<a id="ch-25"></a>

## 25. Kubernetes for backend engineers

[Contents](#contents) · [Role paths](#sec-24-4) · [Lab evidence](#ops-evidence) · [Formulas](#sd-25) · [Worked cases](#math-map)

- [25.1. Decide what the cluster would buy](#sec-25-1)
- [25.2. Follow a release through the control plane](#sec-25-2)
- [25.3. Trace the data path from both sides](#sec-25-3)
- [25.4. Size placement, rollout and downstream capacity together](#sec-25-4)
- [25.5. Define startup, serving and shutdown contracts](#sec-25-5)
- [25.6. Protect the workload and its delivery path](#sec-25-6)
- [25.7. Lab. Break a release, then break only the route](#sec-25-7)
- [25.8. Diagnose an unfamiliar cluster](#sec-25-8)

Your release dashboard says the Deployment has two available replicas. A student still cannot reach the API. Both statements can be true. Readiness checks can hit the right port while the Service targets the wrong one. A working Service can sit behind a broken public route. Even a successful HTTP response can contain another student's cached record.

Start with one question. Which layer made the claim that the service is healthy, and what did that layer actually check?

Read [0.11–0.12](#sec-0-11) for containers and deployment, [6](#sd-6) for routing and capacity, and [13](#sd-13) for overload. This chapter follows a release through Kubernetes, breaks it in two ways and asks you to prove that recovery reached the application.
