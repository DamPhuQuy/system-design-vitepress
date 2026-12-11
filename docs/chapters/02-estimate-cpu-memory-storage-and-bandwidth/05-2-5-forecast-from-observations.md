
<a id="sec-2-5"></a>

### 2.5. Forecast from observations

Follow a cohort through completion, including failures. For class $i$, count original actions $N_i$, total visits $V_{ij}^{\mathrm{total}}$ to resource $j$, and total time $D_{ij}^{\mathrm{total}}$ occupying it. For positive denominators,

$$
v_{ij}=V_{ij}^{\mathrm{total}}/N_i,\quad
s_{ij}=D_{ij}^{\mathrm{total}}/V_{ij}^{\mathrm{total}},\quad
d_{ij}=v_{ij}s_{ij}=D_{ij}^{\mathrm{total}}/N_i.
$$

Weight visit time by visits. One action makes a 2 ms query. Another makes three 10 ms queries. Total time is 32 ms, or 16 ms/action. The visit mean is 8 ms. Two visits per action times 8 ms gives 16. Averaging 2 and 10 first gives the wrong answer, 12 ms/action. If a class never visits a resource, its demand there is zero.

Client time includes network and waits. Use it for calls in flight. For database cores, use database CPU seconds. For pool occupancy, use connection hold time. All three use seconds and answer different questions.

Fit demand on earlier days. Check later days and hold out a real peak. Report signed error $\hat y-y$, absolute error, and $\sum_t|\hat y_t-y_t|/\sum_t y_t$ for positive total demand. The last statistic hides direction. Count peak underestimates separately. Align records by time or action ID so yesterday’s background jobs do not contaminate today’s estimate. Recompute visit counts when failures trigger retries.

**Check.** Two minutes average 100 and 900 requests/s respectively. Predicting 500 for both gets the overall mean right with 80% weighted absolute error. At 500/s capacity, minute two adds 24,000 requests to an initially empty queue if none leave early. Idle capacity in minute one cannot serve future requests.
