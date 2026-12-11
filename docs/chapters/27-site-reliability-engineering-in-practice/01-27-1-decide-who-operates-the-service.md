
<a id="sec-27-1"></a>

### 27.1. Decide who operates the service

Start with what people are trying to do. A student who sees “confirmed” needs a durable seat. The school needs a correct roster. Support needs to resolve uncertain requests without issuing a second seat. Each need implies a different operational responsibility.

Write a short service record. Put it beside the code, link it from alerts and keep an accessible copy outside the service’s failure domain. Never put credentials in it.

| Field | Example for registration |
|---|---|
| User journeys | Submit a seat request, look up its outcome, export the final roster |
| Promise and invariant | Timely, correct decisions for eligible requests. No seat has two active owners. No cross-campus disclosure |
| Authority | One writable database per allocation domain. A cache or notification cannot grant a seat |
| Limits | Tested peak, maximum safe in-flight writes, database connection budget, oldest tolerable pending job, evidence date |
| Owners | Registration team owns code, schema and reconciliation. Platform team owns runtime and database service. Product lead owns enrollment policy. Security lead handles exposure |
| Response | Current primary and backup rotation, escalation path, status channel, independent contact route |
| Change and recovery | Running artifact and configuration, last compatible release, migration state, rollback instructions, restore target and last measured drill |
| Dependencies | Identity, database, network, notification provider. Record each owner, timeout, failure behavior and shared dependencies |
| Review | Last operator to exercise the runbook, unresolved risks, next review trigger |

Agree on authority before an incident. In this example the primary responder can suspend a rollout or disable optional work. The incident commander coordinates broader containment. The database owner verifies writer authority before promotion. Product and operations decide how to reopen registration fairly. Security coordinates evidence handling and disclosure. One person may hold multiple roles. Each decision still needs a named owner and a reachable substitute.

A dependency contract should say what the caller does on silence, stale answers, rate limiting and recovery. If identity is unreachable, public course descriptions may stay available. A privileged export that needs fresh authorization must wait. If email fails, a student can still read a committed result. A provider uptime figure cannot decide either behavior.
