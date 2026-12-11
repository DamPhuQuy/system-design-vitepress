
<a id="sec-1-1"></a>

### 1.1. Turn a requirement into a test

“Support the whole university” says little about what happens when registration opens. Ask what lets a student stop trying. If the answer is a confirmation number they can look up later, the system must save the result before claiming success and let the student recover it after a lost reply.

A functional requirement describes behavior. A quality requirement says how well it must work under specific conditions. A constraint limits your options, such as two operators, one virtual private server (VPS), or a monthly budget. For each important requirement, name the actor, event, operating conditions, affected component, expected response, and measure.

| Property | What to test | How to challenge it |
|---|---|---|
| Correctness | At most one active booking per student and class | Submit twice with different retry keys |
| Safety | Confirmed seats never exceed capacity | Restore an old snapshot and resume sales |
| Liveness | Valid jobs eventually finish once dependencies recover and capacity suffices | Repeatedly reclaim the same unfinished job |
| Durability | Acknowledged data survives the agreed disk failure | Lose the test volume and restore |
| Availability | Eligible operations get usable results in time | Break DNS before requests reach the app |
| Freshness | Published changes appear in search within a bound | Stall one partition while total throughput stays high |
| Capacity | At the target mix, requests meet deadlines and the queue stays stable | Test cold data as well as popular keys |
| Scalability and elasticity | Extra resources raise capacity and arrive in time | End the spike before new instances warm up |
| Recoverability | Restore within the agreed time and data loss limits | Try recovery without the usual key store |
| Security and privacy | Only eligible people can access private content | Switch accounts and reuse a link. Inspect logs and caches. |
| Maintainability | Old and new releases can coexist during a schema change | Roll back the app after migration |
| Cost | Cost per 1,000 successful downloads at the promised quality | Include traffic charges when comparing cheaper servers |

One finite history can disprove a safety claim. A million passing tests cannot prove it for every history. Liveness needs assumptions about progress. A permanent network partition can prevent any answer from the other side. A deadline makes excessive waiting observable. Refusing all bookings would prevent overselling while failing the purpose of the service.
