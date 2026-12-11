
<a id="sec-6-1"></a>

### 6.1. Which tier needs more capacity?

Scaling up adds resources to one node. It keeps many operations local and often simplifies operations. Check whether resizing requires a restart, how long that takes, what the next size costs, and whether the software can use it. Scaling out adds nodes. It helps when the work can be divided and shared dependencies have capacity to spare.

Let $d_i$ be the average resource seconds a request consumes at tier $i$, including every visit. The tier has $m_i$ equivalent parallel units and a target average utilization $u_i$. At a steady completion rate $X$ requests/s with a fixed mix, demand $X d_i$ must fit within $m_i u_i$ at every tier. This gives a planning bound.

$$
X \le \min_i \frac{m_i u_i}{d_i}.
$$

Suppose two app instances have four cores in total. Each request takes 4 ms of app CPU. If you budget 70% utilization, the app tier allows 700 requests/s. A two-core database spending 3 ms of CPU per user request at the same target allows about 467 requests/s. Adding an app leaves the database bound unchanged.

To convert database measurements, divide CPU seconds attributable to the workload by completed requests in the same steady window. Equivalently, multiply mean CPU seconds per query by mean queries per request for the same population. Deduct background capacity from the budget if necessary. Hot locks, I/O, uneven traffic, and tail latency targets can lower the practical limit.

**Change the request mix.** A browse uses 1 ms of database CPU and a write uses 11 ms. At 80% reads, the mean is $0.8(1)+0.2(11)=3$ ms. When enrollment opens, writes rise to 60%, bringing the mean to 7 ms. The same $2\times0.70=1.4$ CPU seconds per second now support only $1.4/0.007=200$ requests/s. Yesterday's 400 requests/s benchmark could have been accurate. Record the operation mix, key skew, and data size with every capacity figure.

For a single fixed-size job, let $f$ be the fraction of single-core time that must run serially. Ideally the remaining work splits evenly across $n$ cores with no coordination cost. Amdahl's law gives

$$
S(n)=\frac{T_1}{T_n}\le\frac{1}{f+(1-f)/n}.
$$

Equality holds in the ideal model because the job takes $T_1 f+T_1(1-f)/n$. The bound allows nonnegative overhead while holding the work, algorithm, and per-core speed fixed. At $f=0.2$, eight cores give at most about $3.33$ times the speed. The limit as core count grows is five.

Many independent requests can run their own serial sections simultaneously, so single-job speedup alone tells you little about aggregate throughput. If they all contend for a shared lock, that lock can set the throughput limit. See [Amdahl, 1967](https://doi.org/10.1145/1465482.1465560).
