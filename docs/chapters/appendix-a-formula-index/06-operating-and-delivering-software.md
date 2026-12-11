### Operating and delivering software

Use the same service, population, and observation window on both sides of a ratio. The letters below are local to their rows. Report empty denominators explicitly and preserve signed overspend.

| Decision | Estimate | Variables and limits |
|---|---|---|
| Can identical Pods fit on one node? | $n\le\min_j\lfloor A_j/r_j\rfloor$ | $A_j$ remaining allocatable amount of resource $j$ after existing reservations; $r_j>0$ effective request per Pod. Also check affinity, ports, storage, and rollout overlap. See [25.4](#sec-25-4). |
| How often do releases need intervention or rework? | Failed deployments / deployments; separately, remedial deployments / deployments | Keep both rates: one failed change can prompt several repairs. See [26.6](#sec-26-6). |
| How much whole-event budget remains with unresolved outcomes? | $[B-b-u,\ B-b]$ signed headroom | For a complete fixed eligible population $N$, target $s$, known bad count $b$, unresolved count $u$, and whole-event allowance $B=\lfloor(1-s)N\rfloor$. Negative values mean overspend. For a guaranteed allowance of further bad events, clamp the conservative lower endpoint at zero; keep the signed interval when reporting headroom. Outcomes must be disjoint. See [27.3](#sec-27-3). |
| When does automation repay its build cost? | $H/(f\Delta h-m)$ weeks | $H$ build hours; $f$ tasks/week; $\Delta h$ hours saved/task; $m$ maintenance hours/week. Requires positive net savings and stable demand; include operating risk. See [27.5](#sec-27-5). |
| How much standby coverage is needed? | Weekly duty hours across roles / available qualified staff | An average cannot prove that a feasible or sustainable schedule exists. Check simultaneous coverage, leave, and skill requirements. See [27.6](#sec-27-6). |
| Which outcomes improved across cohorts? | $\sum_g w_g(p_{new,g}-p_{old,g})$ | Common cohort weights $w_g\ge0$ summing to one; $p$ is a within-cohort rate. Missing strata, selection, and simultaneous workflow changes limit attribution. See [28.7](#sec-28-7). |
| How often does a useful flag reach the operator in time? | Timely true positives / independently verified issues | Requires complete, independent labels and a defined deadline; silent devices, delayed labels, and selective inspection bias the result. See [29.2](#sec-29-2). |

