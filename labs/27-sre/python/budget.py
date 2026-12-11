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

print("Seven policy checks passed.")
