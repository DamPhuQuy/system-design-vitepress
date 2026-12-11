
<a id="sec-13-8"></a>

### 13.8. Trace a cascade and decide when to open a circuit

The ranking service slows down. A minute later students cannot book seats. Booking never calls ranking. How could the failures be connected?

Start with the resources both paths hold. They may share request slots, a database pool, an event loop, memory, a DNS resolver or a gateway connection limit. A trace of one failed booking can omit the calls that consumed all the capacity. Correlate it with **other in-flight work on the same instance**.

#### Reconstruct the feedback loop

Consider this hypothetical incident. The times illustrate a sequence to test against evidence.

| Elapsed | Observation | Mechanism to check |
|---|---|---|
| 0 s | Ranking latency jumps from 20 to 400 ms | Compare outbound queue wait, connect time and remote service time. Was the delay local? |
| 1 s | Active request slots hit the ceiling. API CPU remains low | Slow calls retain scarce slots while waiting. Inspect occupancy by route and stacks of blocked work |
| 3 s | Booking queue time rises before booking SQL time changes | Booking competes for admission upstream of SQL. Compare request starts, handler starts and pool acquisition |
| 5 s | Attempt rate rises while distinct user actions stay flat | SDK, proxy or client retries add work. Check how many previous attempts continue after callers leave |
| 10 s | Readiness probes time out on busy workers. Traffic moves to survivors | Each survivor receives more work. Check endpoint membership and load per healthy instance |
| 20 s | A fallback starts reading directly from PostgreSQL. SQL latency now rises | The workaround moved demand to another shared resource. Compare query fingerprints before and after the switch |
| 60 s | Ranking recovers. Booking remains slow | Queued retries, expired work and cold replacements can sustain overload. Inspect oldest age, cancellation and spare completion capacity |

This is a cascade when a local impairment causes another impairment that spreads or amplifies demand. A high error rate alone does not identify one. Compare a control instance with ranking disabled under the same offered workload. If booking still fails, investigate other shared resources. [Google SRE's incident analysis](https://sre.google/sre-book/addressing-cascading-failures/) explains why a service may need traffic reduced well below its usual capacity to recover.

If $n$ equally loaded instances lose $k<n$ members and total demand stays fixed, demand per survivor multiplies by $n/(n-k)$. Losing two of ten raises per-instance demand 25%. A further 20% increase in attempts gives a combined factor of $1.25\times1.20=1.50$ under even routing. Check sticky traffic and hot tenants before relying on the average. If a backlog of $Q$ still-useful jobs remains and sustained completion capacity is $\mu$ against arrivals $\lambda$, the fluid drain estimate is $Q/(\mu-\lambda)$ only when $\mu>\lambda$. Cancel obsolete reads where safe. Resolve uncertain writes before discarding them.

#### Design the breaker around an explicit decision

A breaker asks whether sending **another attempt** to a particular dependency is useful right now. A timeout bounds an individual wait. A bulkhead caps simultaneous resource use. A retry budget limits extra attempts. A breaker uses past outcomes to change admission. It can leave work already in flight untouched. You often need a concurrency bound even with a breaker.

Choose a scope where failures plausibly share a cause, such as ranking reads to one regional endpoint. A single global breaker lets a broken optional endpoint disable unrelated writes. One breaker per user may never collect enough evidence. Per-process state avoids a new coordination dependency but multiplies probe traffic and resets on restart.

| State | Decision and evidence | Failure to test |
|---|---|---|
| Closed | Admit within normal limits. Record eligible completions in a bounded count or time window | A burst of hung calls occupies every slot before the first timeout contributes evidence |
| Open | Skip the call, count the rejection and invoke the documented degraded behavior. Wait for a cooldown | Local rejections mistaken for remote failures keep the circuit open forever |
| Half-open | Grant a small number of trial permissions atomically. Require timely, valid results before recovery | Concurrent callers all decide to probe, or one hung probe prevents further decisions |
| Recovery | Restore load in steps and monitor dependency latency, queue age and user goodput. Reopen if it deteriorates | A tiny successful probe says little about capacity under full traffic |

Many libraries return directly to closed after successful probes. A gradual ramp may require a separate admission limit. Treat the transition and permission count as concurrent state. Use monotonic elapsed time for cooldown and probe deadlines. Release permits on exceptions and cancellation. Distinguish completions from an earlier state so they cannot accidentally close a new circuit.

For an example count window let $n$ be eligible completed attempts, $f$ failed attempts and $s$ slow attempts. Once $n\ge n_{min}$, a policy could open when $f/n\ge\theta_f$ **or** $s/n\ge\theta_s$. A slow failure may appear in each separate rate. For a single combined bad fraction subtract the overlap. At two eligible completions per second a fresh 20-sample minimum takes about ten seconds to fill after completions start. If calls hang, detection waits for timeouts. A time window that expires sooner than enough samples arrive may never trip. Choose the threshold from healthy variation, the damage a late trip allows and the cost of a false trip.

Define the classifier by operation. Transport failures, dependency timeouts and selected 5xx responses may signal unavailable capacity. A caller's malformed payload or a valid “no seats left” result usually tells you little about dependency health. A 429 scoped to one tenant can warrant throttling that tenant. Record caller abandonment, local pool rejection and breaker rejection separately. Measure a degraded response against the actual user promise even when its HTTP status is 200.

Place retry logic deliberately. A breaker around a whole retry sequence sees one final result and can hide many failed transmissions. A breaker checked per attempt sees each transmission but must prevent retries of its own local rejection. Decide whether waiting for a permit consumes the same end-to-end deadline. Enforce a real transport timeout and instrument remote work that continues after the timeout. Compare the [Resilience4j state machine and sliding windows](https://resilience4j.readme.io/docs/circuitbreaker) with [Azure's circuit breaker design guidance](https://learn.microsoft.com/en-us/azure/architecture/patterns/circuit-breaker).

**Fleet exercise.** Forty instances permit two half-open calls each. A synchronized transition can send 80 probes before any result returns. The dependency can safely take ten concurrent probes across this fleet. A random cooldown reduces synchronization but gives no hard ceiling. Constrain which instances can probe, allocate permits within a shared budget or enforce a limit at the receiver. Include old and new replicas during rollout. Choose a representative safe operation. A cheap health response may never touch the broken resource. Avoid synthetic writes with irreversible effects.

#### Lab. Compare a breaker with a reservation of capacity

Predict which policy protects bookings, which sends the fewest remote calls and which restores full rankings earliest. These can be different answers.

The deterministic Python 3 model has 12 shared request slots. Every 10 ms one optional ranking request arrives. Every 50 ms a booking arrives first on that tick. A booking needs 20 ms. Ranking normally succeeds in 20 ms. Calls starting from tick 100 through 399 time out after 400 ms. Rejected or failed rankings get an immediate cheap fallback once that decision is known. There is no queue, retry or lingering remote work. A cap of eight ranking calls leaves at least four slots for other work.

The illustrative breaker opens after at least ten failures among the latest 20 eligible completions in a full window. It waits one second and permits one trial. The first successful trial restores normal admission. An epoch labels each state transition so late completions release capacity without making a new decision. The single simulation loop serializes admission. Real concurrent implementations need synchronization.

```python
if not __debug__:
    raise RuntimeError("Run this exercise without -O or PYTHONOPTIMIZE so its assertions execute")

from collections import Counter, deque
from heapq import heappush, heappop

def run(limit, breaker):
    # One tick = 10 ms. Completion events run before new arrivals.
    busy, recent, c = [], deque(maxlen=20), Counter()
    state, reopen_at, epoch, active = "closed", 0, 0, 0

    def change(new, t):
        nonlocal state, reopen_at, epoch
        state, reopen_at, epoch = new, t + 100, epoch + 1
        recent.clear()
        if t >= 400 or new == "open" and c["opens"] == 0:
            print(t, state)
        c["opens"] += int(new == "open")

    for t in range(650):
        while busy and busy[0][0] <= t:
            _, kind, issued, ok = heappop(busy)
            if kind == "book":
                c["book_ok"] += 1
                continue
            active -= 1
            c["full" if ok else "fallback"] += 1
            if not breaker or issued != epoch:
                continue
            if state == "probe":
                change("closed" if ok else "open", t)
            elif state == "closed":
                recent.append(not ok)
                if len(recent) == 20 and sum(recent) >= 10:
                    change("open", t)

        if t >= 600:
            continue
        if t % 5 == 0:
            if len(busy) < 12:
                heappush(busy, (t + 2, "book", 0, True))
            else:
                c["book_lost"] += 1

        if breaker and state == "open" and t >= reopen_at:
            change("ready", t)
        if state in ("open", "probe") or active >= limit or len(busy) >= 12:
            c["fallback"] += 1
            continue
        if state == "ready":
            change("probe", t)
        ok = not (100 <= t < 400)
        active += 1
        c["remote"] += 1
        heappush(busy, (t + (2 if ok else 40), "rank", epoch, ok))

    assert not busy and active == 0
    assert c["book_ok"] + c["book_lost"] == 120
    assert c["full"] + c["fallback"] == 600
    print(limit, breaker, *(c[k] for k in
          ("book_lost", "remote", "full", "fallback", "opens")))

for cap, enabled in [(12, False), (12, True), (8, False), (8, True)]:
    run(cap, enabled)
```

Read the summary columns after each run. The transition log prints the first opening and transitions from the recovery tick onward. Counts cover 120 bookings and 600 requests for rankings, including completions after arrivals stop.

| Ranking cap | Breaker | Bookings lost | Remote calls | Full rankings | Fallbacks | Openings |
|---:|---|---:|---:|---:|---:|---:|
| 12 | Off | 55 | 375 | 279 | 321 | 0 |
| 12 | On | 5 | 192 | 170 | 430 | 3 |
| 8 | Off | 0 | 344 | 280 | 320 | 0 |
| 8 | On | 0 | 296 | 278 | 322 | 2 |

The breaker alone first opens at tick 149. Bookings have already been lost. A probe admitted before recovery can time out **after** recovery. In the uncapped breaker run this happens at tick 429. Normal admission resumes at 531 even though calls starting at 400 would have succeeded. With a cap of eight, different sampling and probe timing happen to restore normal admission at 423. Changing the outage duration can reverse that timing advantage.

If booking isolation is the only objective in this model, the cap alone suffices. If remote calls during an outage damage recovery, compare their reduction with the cost of missed full rankings. A policy that rejects every call would minimize remote traffic and serve no full results. Always report both.

**Change the conditions before claiming understanding.**

1. Replace the free fallback with a database read holding a shared slot for ten ticks. Give it its own limit or remove it. Count booking failures and fallback rejections. Explain whether the original reservation still holds.
2. Let timed-out remote work continue for another 80 ticks. Track remote concurrency separately from caller slots. Try one extra retry and compare attempt traffic with distinct requests.
3. Shift the fault by half a cooldown, then slow only one endpoint. Compare one shared breaker against separate breakers. Report false rejections on the healthy path.
4. Port one prediction to a disposable service. Use a controllable stub that delays responses while a second route stays healthy. Hold the **scheduled** arrival rate constant. Record actual starts, lost starts, in-flight calls, breaker state, rejections by reason, remote completions after timeout and timely outcomes for each route. Repeat with no breaker, a cap alone and both. State where the real result contradicts the model.

#### Recover without triggering another wave

First preserve the critical write path and the ability to observe it. Disable expensive optional calls, cap retries at their source and shed work before it takes the contested resource. Reserve enough capacity for recovery probes. Keep liveness checks focused on whether restarting the process can help. Restarting healthy processes because a shared dependency is slow can discard warm state across the fleet.

Next verify that useful completions exceed new admitted demand long enough for backlog age to fall. Track unresolved writes separately. Restore a small traffic share, then increase it only while deadlines, queue age and downstream limits stay within the agreed range. Reverse the last increase if recovery stalls. Mark the incident resolved only after critical user outcomes recover, delayed effects reconcile and the service survives another representative burst. A closed breaker alone establishes none of these facts.

[Apply this to the regional incident](#sec-23-11) · [Contents](#contents)
