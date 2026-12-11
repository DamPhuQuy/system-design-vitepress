
<a id="sec-13-5"></a>

### 13.5. Calculate availability from dependencies

Define success separately for each user journey. An email outage may leave registration usable if students can look up receipts. It can block login entirely when one-time codes arrive by email. Draw the required dependencies for each path.

For binary up/down observations, $A=T_{up}/(T_{up}+T_{down})$. Over stable recurring cycles with finite mean up and down times, long-run availability is $A=E[U]/(E[U]+E[D])$. Some teams use MTBF for mean operating time between failures. Others include the whole cycle from one failure onset to the next. Specify the convention. MTTR can refer to repair, restoration, or full resolution. Here downtime $D$ lasts until users regain service, including detection and rerouting.

If outages start 720 hours apart on average and each cycle includes 2 hours down, $A=(720-2)/720\approx99.722\%$. Cutting downtime to 0.5 hours at the same 720-hour cycle gives $99.931\%$. Request-based availability can be much lower if outages coincide with registration peaks.

| Requirement at a random instant | Formula under independence | Further assumptions |
|---|---|---|
| Every component must work | $A=\prod_i A_i$ | Same reference period and definition of adequate capacity |
| Any one component suffices | $A=1-\prod_i(1-A_i)$ | Perfect routing and enough capacity on each host |
| At least $k$ of $n$ hosts must work | $A=\sum_{j=k}^{n}\binom nj a^j(1-a)^{n-j}$ | Every host has availability $a$ and any set of $k$ suffices |

Two independent app hosts each offer 99.9% availability. If either can carry the load, the ideal app tier reaches $1-0.001^2=99.9999\%$. Add a required database at 99.9% and load balancer at 99.99%, all independent. End-to-end availability falls to $0.999999\times0.999\times0.9999\approx99.88991\%$. If peak demand needs both apps, the app tier alone falls to $0.999^2=99.8001\%$ under the same model.

Two processes on one VPS share power, kernel, and disk. Losing the host stops both. If $H$ denotes healthy shared infrastructure and success requires $H$, then $P(success)=P(H)P(success\mid H)$. Multiply conditional branch probabilities only if the branches are independent given $H$. Suppose $P(H)=0.999$ and each app has availability 0.999 **while the host is up**. With conditional independence and only one app required, the result $0.999\times0.999999$ still falls below 99.9%. Avoid counting host failures twice if app measurements already include them.

A cloud account, DNS, a certificate, configuration, an encryption key, or an operator can also define a shared failure domain. One faulty migration can break two regions together. Where independence lacks evidence, report scenarios separately and measure them in drills. See [AWS on defining availability](https://docs.aws.amazon.com/whitepapers/latest/availability-and-beyond-improving-resilience/understanding-availability.html).

**Will a session finish without interruption?** Over 30 days, host A stops once for 60 minutes. Host B stops 60 times for one minute each. Both reach $1-60/43200\approx99.8611\%$ with equal weight per minute. B may interrupt more two-hour exams that cannot resume. If time to the next failure while running follows an exponential distribution with constant failure rate $\lambda_f$ per hour, the probability of running continuously for $t$ hours is

$$
R(t)=P(T_{failure}>t)=e^{-\lambda_f t}.
$$

Given survival so far, the chance of surviving another small interval $dt$ is approximately $1-\lambda_f dt$. This gives $R'(t)=-\lambda_f R(t)$ with $R(0)=1$. See the [NIST/SEMATECH exponential lifetime model](https://www.itl.nist.gov/div898/handbook/apr/section1/apr161.htm). With 500 hours of mean uptime from recovery to the next failure, $\lambda_f=1/500$ and $R(2)\approx99.601\%$. Fast repair improves uptime, but the first failure still interrupts a continuous session. Scheduled deployments, exam peaks, and common failures cast doubt on a constant rate. With enough data, measure uninterrupted completion directly by time slot and session type. For resumable exams, also measure seconds or answers lost.

If each app is down 1% of the time, simultaneous downtime can range from 0% with no overlap to 1% with complete overlap. Independence gives 0.01%. When both branches are mandatory, subtract the probability of either failing from one. That failure probability is the sum of the two probabilities minus their overlap. Align outage intervals on one timeline and measure their intersection and union. Include failover intervals when the new app is healthy but unreachable. [Oppenheimer, Ganapathi, and Patterson, USITS 2003](https://www.usenix.org/legacy/events/usits03/tech/oppenheimer.html) studied incidents at three Internet services and examined the role of operations. Their categories for causes and recovery times transfer more readily than their historical failure rates.
