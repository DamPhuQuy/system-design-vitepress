
<a id="sec-0-18"></a>

### 0.18. Readiness problems and a study path

[Part 0](#sd-0) · [Contents](#contents)

Use these questions to choose lessons. For an independent test, try [an incident with a hidden cause](#sec-23-10) after you have practiced measurement.

Try these without the answers open. For each one, give a prediction, explain the mechanism and name a measurement that could show you were wrong. If you know the vocabulary but cannot choose a test, repeat the associated lab.

#### Problems

1. **Bytes.** An endpoint sends 400 responses/s. A sample averages 25,000 encoded bytes per response. The interface is rated at 100 Mbit/s. A teammate says utilization is 10%. Check the units and identify what the estimate misses.
2. **Scheduling.** An endpoint spends 5 ms on CPU and 95 ms waiting while holding one database connection for the full 100 ms. At 200 completed requests/s in steady state, estimate mean CPU demand and occupied connections. Would doubling application threads fix a ten-connection limit?
3. **Reachability.** A browser gets a valid HTTPS 502. From the proxy container, connecting to `127.0.0.1:8080` fails. The app runs in another container on the same ordinary bridge network. Which steps already worked? What should you inspect?
4. **Trust.** A student changes a paper ID in the URL and receives another student’s private document. The signed login token is valid. Which check failed? How could a cache preserve the bug after the handler is fixed?
5. **SQL.** A course has two submissions and three tags. Joining both child tables to it produces six rows. How do you compute the correct sum of submission scores? Why can `SUM(DISTINCT score)` be wrong?
6. **Concurrency.** Two handlers each read one remaining seat and then insert different bookings. Each runs inside a transaction. Show an unsafe ordering and propose an enforcement point.
7. **Delivery.** A worker crashes after the provider accepts a message. The queue redelivers it. Can a unique local event row alone prevent a duplicate remote effect?
8. **Cloud.** Two app replicas live in separate zones. Both depend on one database in zone A. A new private subnet has no working path to an external identity provider. Identify two independent reasons login can fail.
9. **Recovery.** The last usable restore point is 10:00. Failure begins at 10:17. Service returns at 11:02 with data through 10:00. Compare this drill with a five-minute recovery point objective and a one-hour recovery time objective. Assume no later replay is possible.
10. **Measurement.** Region A reports 99 timely successes out of 100 and B reports 900 out of 1,000. Calculate the request-weighted result. Explain when a different weighting makes sense.
11. **Capacity.** A queue contains 12,000 jobs. New work arrives at 60/s. Each worker sustains 25/s. How many workers clear it within five minutes while keeping up? State what could invalidate the answer.
12. **Release.** A new writer emits an enum value that old readers reject. Reverting the application binary leaves those values in storage. Design the next release sequence and a test for rollback.

#### Worked answers

1. The payload uses 10 MB/s, or 80 Mbit/s, about 80% of the nominal rate. Compare measured wire bytes in the correct direction, including protocol overhead, compression, retransmission and competing traffic. Check bursts. See 0.1–0.2.
2. CPU demand is $200\times0.005=1$ core on average. Mean occupied connections would be $200\times0.1=20$. Ten connections cap this model at about 100/s. If you actually observe 200/s with ten connections, recheck hold time, pool count and the measurement boundary. More threads can wait for the same ten slots. See 0.3–0.4.
3. The browser reached an HTTPS responder. Identify which proxy generated the 502. Loopback inside the proxy normally points back to that container. Check service discovery, shared network, internal port, app bind address and upstream logs. See 0.5–0.6 and 0.11.
4. The read path failed to enforce object access. Scope the lookup to the authorized tenant and actor. A shared cached response keyed only by URL may bypass the repaired handler. Test a second identity against a warmed cache, then revoke access and repeat. See 0.8 and 0.15.
5. Aggregate submissions by course before joining separately aggregated tags. Keep one row per course in the result. Equal legitimate scores from different submissions must both count. Test two scores of 7 and a course with no submissions. See 0.9.
6. Both reads can precede either insert. A transaction’s isolation and the constraints determine which histories can commit. Claim a unique seat or conditionally decrement the same inventory row and insert the matching booking in that transaction only on success. Check affected rows. Race two separate sessions. See 0.10 and 0.16.
7. The local row cannot atomically control an independent provider. Reuse a stable provider key if supported, query a receipt or reconcile uncertain outcomes. Demonstrate failure between the remote effect and local completion. See 0.15–0.16.
8. Loss of zone A removes the database even if one app survives. Independently, an unreachable identity endpoint can break new logins while existing sessions still work. Probe each dependency from each zone using the runtime identity. See 0.13–0.14.
9. The recovered state is 17 minutes behind the failure point, outside the five-minute objective. The interruption lasted 45 minutes, inside one hour if users could actually complete the required operations at 11:02. The number of lost writes depends on the workload. See 0.12 and 0.17.
10. $(99+900)/(100+1000)=999/1100\approx90.82\%$. Equal regional weighting yields 94.5% and answers a question about the average region. Report both regions when each has its own promise. See 0.2.
11. Clearing 12,000 in 300 seconds needs 40/s beyond arrivals. Total required rate is 100/s, exactly four workers under a constant-rate model. Any startup delay or shared bottleneck can miss the deadline. Check useful completions, age and retries. See 0.15.
12. Deploy readers that handle the new value, verify all relevant readers including workers, then enable the writer. Roll back to a compatible reader or migrate the data safely. Replay a new stored record against the intended rollback binary before release. See 0.7 and 0.12.

#### Find the foundation you need for the next project

Use this table alongside the [study path](#sd-24). The blocks overlap with the projects there. Pick the row that addresses your current gap. Advance when you can reproduce the evidence and explain a changed input. You can work locally.

| Block | Study | Keep this evidence | Next chapters |
|---|---|---|---|
| 1 | 0.1–0.2 | Encoded sizes, a weighted rate and a percentile that changes with the mix | [1](#sd-1)–[3](#sd-3), [20](#sd-20) |
| 2 | 0.3–0.4 | Process and file observations, one race and a justified concurrency bound | [3](#sd-3), [13](#sd-13) |
| 3 | 0.5–0.6 | A packet path, a certificate failure and a distinction between refusal and HTTP failure | [4](#sd-4), [6](#sd-6), [12](#sd-12) |
| 4 | 0.7–0.8 | Request contract, rollback example and denied cross-user access | [5](#sd-5), [14](#sd-14) |
| 5 | 0.9–0.10 | Correct report grain, query plan, two-session history and restore evidence | [7](#sd-7)–[9](#sd-9) |
| 6 | 0.11–0.12 | Repeatable build, persistence check and compatible rollback | [6](#sd-6), [13](#sd-13)–[14](#sd-14) |
| 7 | 0.13–0.14 | Network and identity diagrams, failure domains and a cost estimate with units | [13](#sd-13), [22](#sd-22) |
| 8 | 0.15–0.18 | Lost-reply experiment, replay evidence, measurement plan and a reversible deployment decision | [10](#sd-10)–[11](#sd-11), [15](#sd-15)–[23](#sd-23) |

**Ready for Chapter 1?** Pick a familiar operation. Draw its normal path from client to durable state. Mark where a caller can lose a reply, where access is checked and where two writers compete. Estimate one capacity limit with units. Show one failed test and the evidence that explains it. If any step is guesswork, write down the missing observation. Carry that uncertainty into the design.

[Begin Chapter 1](#sd-1) · [Return to Part 0](#sd-0) · [Study plan](#sd-24)
