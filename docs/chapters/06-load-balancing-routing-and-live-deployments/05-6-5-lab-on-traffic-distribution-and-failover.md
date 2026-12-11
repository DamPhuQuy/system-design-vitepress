
<a id="sec-6-5"></a>

### 6.5. Lab on traffic distribution and failover

Have both apps return 200 on a cheap read such as `/api/ping`. Use the configuration above on a private container network and publish the proxy to host loopback port 8080. If running Nginx directly, listen only on `127.0.0.1:8080` and replace upstream names with the two lab addresses. Predict the split, then use 60 sequential requests to observe routing. Use the later benchmark lab to measure capacity.

```bash
for i in $(seq 1 60)
do
  curl -sS --max-time 3 -D - -o /dev/null http://127.0.0.1:8080/api/ping |
    grep -Ei '^(HTTP/|X-Lab-Upstream:)'
done
```

1. Count requests and statuses by upstream. During a longer run, stop only app2, keeping the proxy and addresses fixed. Use timestamped access logs with the upstream address to identify the first failure, attempts after temporary exclusion, and the first successful selection after recovery. Sparse traffic may never meet the passive failure threshold within its window.
2. If the apps support sessions, sign in on A and force the next request to B through the test configuration. Check permissions and access to a newly created file. Repeat with A stopped. If login fails to carry over, inspect session storage and verification keys.
3. Six app pools allow 20 database connections each. Two workers allow eight each. Reserve 12 for administration. The total budget is 130. What needs to change if a rolling deployment adds one temporary app?

**Expected results.** Healthy targets should get roughly 40 and 20 requests. Busy time can differ substantially. Some requests may fail before the proxy withdraws app2. If app2 returns at a new IP, check how the configured Nginx instance refreshes names.

Normal maximum connection demand is $6\times20+2\times8+12=148$. During rollout it reaches 168. If all seven apps can coexist, the uniform ceiling is $\lfloor(130-16-12)/7\rfloor=14$ per app. Measure pool waits and database contention before choosing the operating value. If a shared pooler sits in between, budget both sides separately.

A working route to two app instances raises a concurrency question. When both instances try to allocate the final seat, what enforces a single successful enrollment?
