
<a id="sec-2-1"></a>

### 2.1. Decide what to count

Opening a page might mean one user action, six HTTP requests, three SQL queries, and dozens of disk reads. Label each rate with its boundary. Distinguish requests offered, admitted, started, completed, and completed correctly. They diverge under load.

For $N$ operations in $T$ seconds, the average rate is $N/T$. With $D$ daily active users, $a$ actions per user, and $k$ requests per action weighted by action count,

$$
\lambda_{\mathrm{avg}}=Dak/86400,\qquad
\lambda_{\mathrm{peak}}=p_T\lambda_{\mathrm{avg}}.
$$

State the time bin for the peak factor $p_T$. Hourly peaks hide second-long bursts. If groups differ, sum $D_i a_i k_i$ across groups before dividing by time.

For 100,000 active users, 12 actions/day, and three requests/action, expect 3.6 million requests/day, or 41.7/s. A peak minute at 24 times the average gives 1,000/s during that minute. Measure the factor or test several values. Account count alone cannot tell you.

Cross-check with active sessions. At 0.2 requests/s each, 300, 5,000, and 50,000 active students generate 60, 1,000, and 10,000 requests/s. If 3,000 students click within half a second, that burst runs at 6,000/s. With no other traffic the minute averages just 50/s. Record burst length, frequency, and recovery time.
