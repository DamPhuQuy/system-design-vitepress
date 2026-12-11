### Foundation formulas

| Question | Calculation | Variables, units, and limits |
|---|---|---|
| How many values fit in a field? | $2^b$ patterns | $b$ is an integer number of bits. Some encodings reserve patterns. See [0.1](#sec-0-1). |
| How much payload crosses the link? | $8rE[B]$ bit/s | $r$ is messages/s and $E[B]$ is mean bytes/message. Counts payload only; measure both directions and add protocol overhead at the chosen boundary. See [0.2](#sec-0-2). |
| How do I combine group means? | $\sum_i n_i\bar{x}_i/\sum_i n_i$ | Disjoint groups; $n_i$ observations and group mean $\bar{x}_i$. Do not average percentiles this way. |
| Which sorted sample gives percentile $p$? | $x_{(\lceil pn\rceil)}$ | Sort $n$ observations and index from one; nearest-rank convention, $0<p\le1$. Other estimators may interpolate. |
| How likely are two failures together? | $P(A\cap B)=P(A)P(B\mid A)$ | Requires $P(A)>0$. Independence is a separate assumption. |
| How many instances tolerate $f$ losses? | $n\ge f+\lceil r/c\rceil$ | $r$ is peak demand in requests/s; $c$ is tested per-instance requests/s within the service target. Assumes equal load, sufficient routing, no shared limit, and capacity after losses. See [0.17](#sec-0-17). |

