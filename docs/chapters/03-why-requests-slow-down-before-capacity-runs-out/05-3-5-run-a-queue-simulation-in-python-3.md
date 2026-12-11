
<a id="sec-3-5"></a>

### 3.5. Run a queue simulation in Python 3

Predict what happens to p99 if every job takes exactly 10 ms instead of an exponential time with the same mean. Save this as `queue_lab.py` and run `python3 queue_lab.py`. A job starts when both it and the server are ready. The first 10,000 arrivals warm up the initially empty system.

```python
import math, random, statistics

def simulate(rate, fixed):
    arrivals, service = random.Random(17), random.Random(23)
    now = free = 0.0
    times = []
    for i in range(210000):
        now += arrivals.expovariate(rate)
        duration = 0.01 if fixed else service.expovariate(100)
        free = max(now, free) + duration
        if i >= 10000:
            times.append(free - now)
    times.sort()
    return statistics.mean(times)*1000, times[math.ceil(.99*len(times))-1]*1000

for rate in (50, 80, 95):
    for fixed in (False, True):
        mean, p99 = simulate(rate, fixed)
        print(rate, "fixed" if fixed else "exp", round(mean, 1), round(p99, 1))
```

One run produced the following times in milliseconds.

| Arrivals/s | Exponential mean | Exponential p99 | Fixed mean | Fixed p99 |
|---:|---:|---:|---:|---:|
| 50 | 20.1 | 92.4 | 15.0 | 43.2 |
| 80 | 51.2 | 235.2 | 29.8 | 112.2 |
| 95 | 216.0 | 949.9 | 98.4 | 408.1 |

At 95/s the exponential run averaged 216 ms against a theoretical 200. A single long queue affects many consecutive samples. Try five seed pairs. Then set arrivals to 105/s and double the sample count. There is no steady mean in that case. Cap the queue and count rejections. How would you report a lower p99 if more work was lost?
