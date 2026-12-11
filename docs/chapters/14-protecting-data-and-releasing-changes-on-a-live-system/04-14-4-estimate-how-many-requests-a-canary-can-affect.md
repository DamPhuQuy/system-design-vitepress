
<a id="sec-14-4"></a>

### 14.4. Estimate how many requests a canary can affect

In a window with $N$ comparable requests, route fraction $f$ to the new version. Let $e_c$ and $e_b$ be the error probabilities for the canary and control. The first equation is a request-weighted mean. The second estimates extra errors assuming the canary group would also have had error probability $e_b$ on the old version and neither group affects the other.

$$
e_{all}=(1-f)e_b+fe_c,\qquad
E[\Delta N_{\mathrm{error}}]=Nf(e_c-e_b).
$$

Take $N=200000$, $f=0.02$, $e_b=0.001$, and $e_c=0.011$. Of 4,000 canary requests, expect 44 errors instead of 4, an increase of 40. The overall error rate moves only from 0.10% to 0.12% while the canary error rate is 11 times the control rate. Split dashboards by version and journey. If both groups overload a shared database, both can deteriorate together. Track absolute thresholds and pre-deployment baselines too.

Suppose each eligible request independently has probability $p$ of revealing a particular fault. The chance of seeing it at least once in $n$ trials is $1-(1-p)^n$. To reach detection probability $q$ or higher, require

$$
n\ge \left\lceil\frac{\ln(1-q)}{\ln(1-p)}\right\rceil,\qquad 0<p,q<1.
$$

At $p=0.001$ and $q=0.95$, this takes 2,995 **eligible trials**. If the affected endpoint receives 1% of the 4,000 canary requests, roughly 40 trials give only a 3.9% detection chance. This calculation assumes an identifiable fault signature. Comparing noisy rates requires a separate statistical design, covered in the benchmarking chapter. Repeated users or class-specific failures can violate independence.

Set rollout decisions in advance. Stop immediately on an authorization or seat invariant violation. Hold the traffic share when samples are insufficient. If you lose the ability to detect serious harm, stop the canary or revert to the verified path. Expand only after functional, performance, and capacity checks pass over a representative interval. One daytime hour gives no evidence about a nightly job. See the [Google SRE Workbook on canary releases](https://sre.google/workbook/canarying-releases/).

**Work backward from tolerable harm.** Suppose demand is 500 requests/s. You expect at most 120 seconds between fault onset and complete traffic withdrawal. The scenario assumes an error increase of 5 percentage points. To keep *expected* extra errors at or below 30 in this scenario, choose

$$
f\le\frac{30}{500\times120\times0.05}=0.01.
$$

At 1%, only 600 requests reach the canary in 120 seconds. If 1% use the rare endpoint, expect just 6 relevant trials. Before increasing exposure, generate representative synthetic traffic in a test environment, exercise the endpoint directly, and shorten detection or rollback time. Actual harm can exceed the estimate if the release breaks every request, affects the shared database, or takes longer to withdraw. Test confidentiality before exposing any real data.
