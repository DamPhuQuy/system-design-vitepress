
<a id="sec-27-3"></a>

### 27.3. Turn an error budget into a release decision

A burn alert answers “Do we need to respond now?” An error budget policy answers “Which risks may we take next?” Fast burn can require mitigation with plenty of budget left. A quiet service can still have an exhausted rolling budget.

Draft a policy with the product owner, developers and operators while the service is healthy. Use [Google’s example policy](https://sre.google/workbook/error-budget-policy/) as one organization’s example. Decide how to handle dependency failures, changes beyond your control and missing measurements. Preserve the user-facing loss even if another team owns the repair.

**Example policy.** Over a rolling 28 days, at least 99.9% of eligible enrollment intents must receive a correct, durable outcome within two seconds. A correct refusal because the course is genuinely full qualifies. A refusal caused by overload counts as bad. Count each intent once, including attempts that time out at the edge. Keep a separate loss estimate for users who never reach that edge. Evaluate per campus as well as globally. A correctness or privacy violation opens an incident independently of this percentage.

| Condition | Change decision | Who revisits it? |
|---|---|---|
| Active harmful incident, invariant failure or uncertain write authority | Contain damage, suspend affected mutations and ordinary rollouts. Preserve diagnostic and reconciliation data | Commander with relevant data or security owner |
| Missing evidence could change the decision | Pause exposure increases. Restore measurement and bound the unknown population | Service owner and telemetry owner |
| Budget exhausted or forecast loss exceeds remaining balance | Hold ordinary risky changes in the affected scope. Permit narrowly reviewed repairs | Service and product owners at each review |
| Positive conservative headroom, no active burn or unresolved blocker | Consider a limited rollout. Set a stop signal, owner and maximum exposure | Release owner during rollout |

Emergency security or reliability repairs can justify change during a hold. Record the harm of waiting, exact scope, approver, expiry, independent verification and recovery path. A policy that prohibits repairing the cause can prolong the outage. A permanent exception makes the policy meaningless. Keep an audit of excluded traffic and policy revisions. Never silently change yesterday’s target to erase a miss.

#### Lab. Evaluate a change with uncertain observations

Suppose the full window contains 2,400,000 eligible intents. Of these, 2,140 are known bad and 180 are unresolved. The remaining intents are known good. The budget allows 2,400 bad outcomes. The current balance lies between 80 and 260. A separate release forecast predicts up to 60 additional bad outcomes, and the team reserves 40 against unrelated risk. Would you proceed?

For this short exercise, hold the denominator fixed and treat forecast losses as potential replacements of otherwise good outcomes. The conservative balance after the release and reserve is $80-60-40=-20$. Hold expansion. If 150 unknowns are confirmed good, the conservative balance rises to 230 before the forecast and 130 afterward. A limited rollout becomes a candidate. You still need live burn, cohort, safety and rollback checks. The release estimate is a scenario, so recalculate if traffic or detection delay changes.

Run this exact-integer policy check with Python 3.11+. It assumes complete enumeration of eligible intents, with each marked good, bad or unknown. If the denominator itself is incomplete, stop and repair the measurement.

```python
if not __debug__:
    raise RuntimeError("Run this exercise without -O or PYTHONOPTIMIZE so its assertions execute")

def decision(total, bad, unknown, forecast, reserve, *, blocked=False):
    values = (total, bad, unknown, forecast, reserve)
    if any(type(v) is not int or v < 0 for v in values) or bad + unknown > total:
        raise ValueError("invalid counts")
    if total == 0:
        return ("contain" if blocked else "no evidence"), None
    limit = total // 1000  # exact whole failures for a 99.9% target
    low, high = limit - bad - unknown, limit - bad
    if blocked:
        return "contain", (low, high)
    if high <= 0 or high < forecast + reserve:
        return "hold", (low, high)
    if low <= 0 or low < forecast + reserve:
        return "resolve unknowns", (low, high)
    return "review limited rollout", (low, high)

n = 2_400_000
assert decision(n, 2140, 180, 60, 40) == ("resolve unknowns", (80, 260))
assert decision(n, 2140, 30, 60, 40) == ("review limited rollout", (230, 260))
assert decision(n, 2401, 0, 0, 0) == ("hold", (-1, -1))
assert decision(n, 0, 0, 0, 0, blocked=True)[0] == "contain"
assert decision(999, 0, 0, 0, 0)[0] == "hold"
assert decision(0, 0, 0, 0, 0)[0] == "no evidence"
assert decision(0, 0, 0, 0, 0, blocked=True)[0] == "contain"
```

The 999-event case has perfect observed success and no room for a single whole failure. This deliberately conservative policy holds changes. For low volume, design an explicit review process with longer observation, synthetic coverage and a maximum absolute incident count. Distinguish sparse evidence from measured failure.

**Change the window.** Starting from the first case, 200,000 old known outcomes leave, including 350 failures. Another 100,000 enter, including 40 failures and no new unknowns. The new total is 2,300,000 and known bad falls to 1,830. With 180 still unknown the balance is 290–470. Most of this apparent improvement came from an old incident aging out. Reopen only after the agreed recovery checks, a representative healthy interval and review of the repair. See [18.2](#sec-18-2).
