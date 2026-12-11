
<a id="sec-18-6"></a>

### 18.6. A service with very few transactions

A payroll system runs for just 40 companies each month. Each needs a correct, complete, downloadable file by its deadline. With one event per company and a monthly 99.9% target, the budget is 0.04 failures. One late delivery spends 25 times the budget. A report based only on completed jobs could be empty during a month-long stall.

How would you detect risk before the deadline? Keep an independent schedule of obligations outside the queue. Compare the number of valid outputs with the number due at each deadline. Verify every file. Estimate spare time as $D-t-\widehat R$, where $D$ is the deadline, $t$ the current time and $\widehat R$ the remaining duration estimated from similar runs, including waits and verification.

Use consistent units and report prediction error. Alert early if the margin falls below the time the team needs to rescue a run. Replay past incidents and include a case where no job ever starts. Keep reporting actual deadline outcomes separately. Predicted spare time helps decide when to intervene.
