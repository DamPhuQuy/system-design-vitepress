
<a id="math-map"></a>

### A worked calculation for each chapter

Read a row from right to left when debugging. First ask what could invalidate the answer. Then identify the measurement you would need. Finally do the arithmetic. Each row is a separate hypothetical case. Use the companion `00-math/checks.py` to reproduce the numbers and change the inputs. These are arithmetic checks. The experiment that validates the model is a different task.

#### From a program to a distributed service

| Chapter and decision | Calculation | What to inspect before using it |
|---|---|---|
| [0. How many cores did this process use?](#sec-0-4) | Across all its threads, 14 user CPU seconds plus 6 kernel CPU seconds over 10 elapsed seconds gives $(14+6)/10=2$ average cores | This is 50% of a four-core allowance. A process tool may display 200% against one core. Check quotas, throttling and interval alignment |
| [1. Can we defend a quality claim?](#sd-1) | Among 1,000 eligible actions, 975 known good and 15 unknown give a possible success range of 97.5–99%. A 98% decision remains open | Verify population completeness. This interval represents missing outcomes, not sampling uncertainty |
| [2. How much sustained traffic can the CPU budget carry?](#sec-2-2) | Six cores at an illustrative 60% operating target provide 3.6 CPU-s/s. At 9 ms CPU per action, the estimate is $3.6/0.009=400$ actions/s | Include unsuccessful attempts and background work exactly once. Check memory, I/O and downstream limits separately |
| [3. Can we invert a tail target?](#sec-3-3) | For an FCFS M/M/1 residence time, $P(W>t)=e^{-(\mu-\lambda)t}$. Requiring at most 1% over 0.1 s needs $\mu-\lambda\ge-\ln(0.01)/0.1\approx46.05$/s. At 80 arrivals/s, $\mu$ must reach about 126.05/s | One stable queue with the stated distributions. Round up if capacity is purchased in whole units. Bursts and heavy tails can defeat this estimate |
| [4. Can the payload meet the deadline?](#sec-4-2) | Two decimal MB over an effective 40 Mbit/s path need at least $16/40=0.4$ s if that rate is a ceiling | A 300 ms target already fails. Check compressed bytes, setup and overlap before tuning application code |
| [5. How long must retry records live?](#sec-5-1) | If clients can retry for 24 h after first acceptance and the last request can spend 2 h in transit or internal queues, retain recognition for at least 26 h from acceptance under these bounds | A later manual replay or unbounded delay defeats a finite guarantee. A durable business constraint may be necessary |
| [6. Can one host disappear?](#sec-6-4) | Five hosts sustain 90 useful requests/s each. Losing one at 320/s leaves $4(90)-320=40$/s spare | Verify routing convergence, skew, temporary drain and shared dependencies during the loss |
| [7. Did an index remove unnecessary work?](#sec-23-7) | A query goes from 12,000 to 600 page accesses for the same 30 rows. Visits per output fall from 400 to 20, a 95% reduction | Verify identical ordered results and write overhead. A page visit is neither a physical I/O nor a fixed amount of latency |
| [8. Will the replica catch up?](#sec-8-2) | With 900 MiB outstanding, apply at 40 MiB/s and generation at 25 MiB/s, catch-up needs $900/(40-25)=60$ s | Match positions and units. At equal rates the positive backlog persists |
| [9. Is adding shards enough?](#sec-9-2) | One indivisible key receives 18% of 5,000 writes/s, or 900/s. Its owner can sustain 700/s. Even perfect placement of other keys leaves at least 200/s excess | Check whether the invariant permits splitting this key. An average across shards hides the limit |
| [10. What hit rate protects the origin?](#sec-10-2) | At 2,000 lookups/s and a source limit of 300 reads/s, one read per miss requires $h\ge1-300/2000=85\%$ | Reserve room for bypass, refresh and cold starts. Equality leaves no spare capacity |

#### Delivery, failure and measurement

| Chapter and decision | Calculation | What to inspect before using it |
|---|---|---|
| [11. Will extra consumers meet the recovery deadline?](#sec-11-4) | Start with 12,000 distinct jobs and return to zero backlog in 300 s while 60 new jobs/s arrive. Need $60+12000/300=100$ useful jobs/s. At 80% progress per attempt that means 125 attempts/s | Verify what counts as progress. Acknowledgements, commits and retries can move independently of business effects |
| [12. What does a live room send?](#sec-12-3) | At 8 messages/s, 750 actual recipients per message and 500 bytes per copy, payload is 3 MB/s or 24 Mbit/s | Measure recipients per event. Retransmission, encryption and framing add bytes |
| [13. Is the restore point safe?](#sec-13-9) | Impact starts at 10:30. The latest verified mutually consistent state is 10:18. Exposure is 12 minutes. User service verified at 11:05 gives 35 minutes of interruption | Reconcile acknowledged IDs. Time exposure does not count lost writes. Keep data repair and backlog clearance times separate |
| [14. How much harm can a canary hide?](#sec-14-4) | At 5% actual traffic, candidate errors of 8% and baseline errors of 0.2% give $0.05(0.08)+0.95(0.002)=0.59\%$ overall | The aggregate conceals an unacceptable candidate cohort. Compare eligible cohorts directly |
| [15. How likely is a sampled trace?](#sec-15-5) | For 50 affected requests each sampled independently at 2%, the chance of at least one sample is $1-0.98^{50}\approx63.6\%$ | Correlated sampling or exporter loss changes the answer. An empty trace search cannot prove absence |
| [16. How do we combine failure ratios?](#sec-16-2) | One instance has 1 failure in 10, another 9 in 990. The fleet has $10/1000=1\%$ | Aggregate compatible counts after handling resets. Equal instance weights answer a different question |
| [17. How quickly will telemetry fill storage?](#sec-17-3) | Ingest 4 MiB/s and reclaim 1.5 MiB/s. With 9,000 MiB usable above reserve, headroom lasts $9000/2.5=3600$ s | Include indexes, compaction peaks, actual retention cleanup and peak ingest |
| [18. What did this burst consume?](#sec-18-3) | A fixed million-event period at 99.9% allows 1,000 bad events. A burst of 80 consumes 8% of that allowance | A rolling period loses old events. A forecast period total makes this share provisional |
| [19. How many race trials are enough?](#sec-19-3) | **If** each independent trial exposes a fault with probability 1%, $1-0.99^n\ge0.95$ requires $n\ge299$ | The fault probability is usually unknown and schedules repeat. Force the suspected interleaving and reason about all allowed outcomes |
| [20. Did the change help enough?](#sec-20-6) | A matched latency measure falls from 200 to 160 ms. Reduction is 20%. The inverse ratio is $200/160=1.25$. Neither proves 25% more sustainable throughput | Repeat runs, quantify uncertainty, compare errors and verify the same work completed |
| [21. How much scheduled demand was served?](#sec-21-2) | Schedule 10,000 single-action iterations. Drop 400 before start. Of the 9,600 started, 9,120 finish correctly on time. Success is 95% of starts and 91.2% of the schedule | A dropped generator iteration never reached the service. Diagnose generator limits before attributing it to server rejection |

#### Economics, operations and field work

| Chapter and decision | Calculation | What to inspect before using it |
|---|---|---|
| [22. Is the cheaper host actually cheaper?](#sec-22-1) | A period costs 180 units for 900,000 verified successes, or 0.20 per thousand. Another costs 160 for 640,000, or 0.25 per thousand | Use the same quality target and include shared operating costs |
| [23. How long can we investigate memory growth?](#sec-23-8) | 180 MiB of headroom at 3 MiB/min gives 60 minutes. Reserving 15 minutes to drain leaves at most 45 minutes under that trend | Check the actual limiting cgroup, other processes and sudden allocations. Treat the estimate as conditional |
| [24. Can a partner clear the outage?](#partner-transfer) | With 240,000 pending and 500 new/s, a 900 s deadline needs 766.67 useful/s. At 90% progress, provision at least 852 whole attempts/s | Follow deferred work across boundaries. A shorter internal queue can coexist with growing customer delay |
| [25. Does rollout fit the database?](#sec-25-4) | With 120 usable connections, 20 other clients and 11 overlapping Pods, each equal pool can use at most $\lfloor100/11\rfloor=9$ | Include terminating Pods and check whether smaller pools still meet deadlines |
| [26. Did a release cause rework?](#sec-26-6) | Among 20 deployments, two require intervention and four deployments implement repairs. Change fail rate is 10%. Rework rate is 20% | Count deployments once within each measure. Preserve links from triggering to corrective releases |
| [27. Does automation repay its cost?](#sec-27-5) | Saving 9 minutes each on 50 weekly tasks frees 7.5 h. Subtract 1.5 h upkeep. A 42 h build pays back in seven weeks at the same volume | Include review, failure cost and whether task demand could be removed |
| [28. How much did the customer gain?](#sec-28-7) | Saving a mean of 1.5 minutes per eligible case across 2,000 cases per month gives 50 h/month before upkeep | Compare equivalent cohorts, include nonusers and check harmed subgroups. Freed time may have no immediate cash value |
| [29. Are missing devices invisible?](#sec-29-7) | Of 100 expected slots, 75 arrive in time, 20 late and five never arrive by cutoff. Timely delivery is 75%. By the cutoff, 95% arrived. Seven timely true positives among ten independent issues give 70% workflow recall | Keep schedule, observations and inspection labels separate. A silent device cannot report its own absence |

#### Invert the model before changing the system

Take the Chapter 11 row. If operations can supply only 110 attempts/s with an 80% useful fraction, the service can retire 88 distinct jobs/s. With 60 fresh jobs/s the spare rate is 28/s. Returning to zero backlog needs about 429 seconds. With strict FIFO and equal costs, the original 12,000 alone could finish in about 136 seconds while newer work accumulates. To meet 300 seconds at that capacity, fresh admissions could be at most $88-12000/300=48$/s. Where do the other 12/s go?

If the upstream caller still waits, a local admission change cannot satisfy an end-to-end deadline for all work. Reduce work per job, improve the useful fraction, add verified capacity or agree on a different promise. Now recompute with a conservative observed rate and one unavailable worker. A decision that changes under a small plausible input change needs a better measurement.
