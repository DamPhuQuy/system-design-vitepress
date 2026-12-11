
<a id="sec-20-1"></a>

### 20.1. Choose the measure and its denominator

Use a monotonic client clock to record scheduled start $t_s$, actual start $t_a$, and finish $t_f$. Generator lag is $t_a-t_s$. Time from dispatch to completion is $t_f-t_a$. Latency relative to the intended arrival is $t_f-t_s$. An iteration that never starts has no $t_f$. Report dropped iterations separately.

Over $T$ seconds, distinguish scheduled, started, completed, and useful operations. For one request per operation with no retries,

$$
\lambda_s=N_{scheduled}/T,\quad
\lambda_a=N_{started}/T,\quad X=N_{finished}/T,\quad
G=N_{\text{correct and on time}}/T.
$$

Here *goodput* $G$ counts useful operations per second. With retries, report physical requests/s and distinct logical operations/s separately. For batches, report batches/s and items/s.

If work crosses window boundaries, the change in the number of in-flight operations is $I_{end}-I_{start}=N_{started}-N_{finished}$. Count every terminal outcome, including cancellations, at the same boundary. For an on-time fraction, another valid design follows all operations that **start** in the window until the last deadline. Keep completion counts and start cohorts separate.

Suppose a 100-second run schedules 100,000 requests. Of these, 98,000 start and finish during the run. Of 97,000 correct results, 95,000 arrive on time. The four rates are 1,000, 980, 980, and 950/s. The correct and timely fraction is 96.94% of requests sent and 95% of requests scheduled. The run cannot certify that the server received 1,000/s. The 2,000 unsent requests tell us nothing about server-side loss.

For asynchronous work, base $G$ on the final result. A service can return more HTTP 202 responses per second while its queue grows without bound. For files, add useful bytes/s and time to first and last byte. For enrollment, separate legitimate “class full” replies from infrastructure failures. If all seats fill in the first minute, most of the run may exercise a cheap rejection path.
