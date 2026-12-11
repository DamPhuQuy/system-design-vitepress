
<a id="sec-1-7"></a>

### 1.7. Decide between competing goals

This exercise adapts [SEI’s ATAM](https://sei.cmu.edu/library/the-architecture-tradeoff-analysis-method/) and [quality scenarios](https://resources.sei.cmu.edu/asset_files/Presentation/2007_017_001_22589.pdf). A carrier disconnects for 15 minutes at peak. The service must still accept valid orders on time, catch up within 10 minutes of recovery, and issue at most one shipping instruction per order version.

1. Rank scenarios by impact and difficulty. Eliminate choices that break hard limits. Agree who can change each requirement.
2. Split reliability into acceptance and eventual delivery. Measure acceptance latency and pending age separately. Check the whole journey too.
3. A synchronous carrier call cannot confirm carrier acceptance during the outage. A durable local order plus a background worker can promise receipt. If users need confirmed shipping, renegotiate the contract or find another route.
4. Find the sensitive parameter. At 20 orders/s, 900 seconds offline creates 18,000 pending orders. Clearing them in 600 seconds while arrivals continue needs at least $20+18000/600=50$ useful completions/s under steady flow. A carrier cap of 30/s rules out the design regardless of queue size. Allow for retries, startup, and variability.
5. Increasing workers may shorten the queue while increasing throttling and database contention. Test whether the carrier suppresses duplicates after a lost acknowledgment. Assign an owner and a review date.

If one feasible option matches or beats another on every agreed criterion and improves at least one, it Pareto-dominates the other. Otherwise show how priorities affect the choice. Use weights only when stakeholders accept the scales and trade-offs. Vary the weights to see if the decision reverses.

**Check.** The carrier now allows 60 attempts/s. Retries consume 20% without completing new work. Useful capacity is 48/s. With 20 new orders/s, the backlog shrinks by 28 useful orders/s and clears in about 643 seconds. Keep attempted calls and useful order completions in separate units. The deadline still fails.
