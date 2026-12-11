
<a id="sd-0"></a>

## 0. Backend and cloud foundations

[Formula index](#sd-25) · [Worked cases](#math-map)

You click **Book**. The page spins and eventually says “Try again.” Did you get a seat?

Your browser knows that it did not receive a usable answer in time. To find out whether the booking committed, you need evidence from the system that owns it. To build a safe retry, you need to understand both sides of that gap. This part follows the bytes across it.

**Starting point.** You can write and run a small program with functions, loops, conditionals, lists and maps. If that still feels hard, implement a waiting list in your strongest language. Accept a name, reject duplicates, cancel by ID and return the next person in order. Write an example that fails on an empty list, then fix it. Keep that program. Later you will ask what happens when two copies run at once.

You can study the core ideas without a cloud account. Each group of labs uses a small dataset. Some later exercises reuse a service or table from the preceding lesson. Use Linux or a Linux VM for OS commands. Python 3.11+ with SQLite suffices for the integrated lab. Install other tools only for the exercises you choose. Work in a disposable directory with invented records and credentials. Never point a fault experiment at a shared service.

**Find your starting point**

- If you can code but have never deployed a service, start with one request. Use the [stage A exercise](#sd-24) and draw each boundary as you cross it.
- If you already build APIs, start with the [readiness problems](#sec-0-18). Return to a lesson whenever you cannot predict the result or explain how to check it.
- If you run a backend on one VM, trace one real request through 0.5–0.10. Use 0.11–0.17 to decide what moving a component would buy.
- If you want to start the main course today, learn 0.1–0.2, try the booking failure in 0.16, then use the dependency map in 0.18.

#### Lessons

**Programs and machines**

- [0.1. From values in code to bytes on the wire](#sec-0-1)
- [0.2. The math behind a measurement](#sec-0-2)
- [0.3. Linux, hardware and the life of a process](#sec-0-3)
- [0.4. Concurrency, memory and I/O from first principles](#sec-0-4) · [Netty, WebFlux, Vert.x and virtual threads](#runtime-bridge)

**Networked applications**

- [0.5. Networking from local sockets to the Internet](#sec-0-5)
- [0.6. DNS, TLS, HTTP and reverse proxies from first principles](#sec-0-6)
- [0.7. How a backend handles one request](#sec-0-7)
- [0.8. Identity, sessions and access control](#sec-0-8)

**Storage and deployment**

- [0.9. Relational data and SQL from scratch](#sec-0-9)
- [0.10. How databases execute, isolate and persist work](#sec-0-10)
- [0.11. From source code to a running container](#sec-0-11)
- [0.12. Deployments, infrastructure as code and everyday operations](#sec-0-12)

**Cloud infrastructure**

- [0.13. Cloud fundamentals and choosing compute and storage](#sec-0-13)
- [0.14. Cloud networking, identity, and failure domains](#sec-0-14)

**Putting the pieces together**

- [0.15. What changes when work crosses a process boundary?](#sec-0-15)
- [0.16. Lab. Lose a reply after commit](#sec-0-16)
- [0.17. Take a backend from one machine to the cloud](#sec-0-17)
- [0.18. Readiness problems and a study path](#sec-0-18)

#### Follow one request

```mermaid
flowchart TD
  C[Browser] -->|HTTPS| P[Reverse proxy]
  P --> A[Booking handler]
  A -->|One transaction| D[(Bookings and pending events)]
  W[Worker] -->|Read pending events| D
  W -->|Event ID| M[Notification service]
  A -.->|Timing and outcome| T[Telemetry]
  W -.-> T
```

You can run the handler and worker on one machine. The arrows describe calls. A call can wait, fail, or finish while the caller has already given up. The database stores facts that must survive a restart. Telemetry gives you clues when something goes wrong. If the last log line is missing, you still need a way to look up the booking.

Read the diagram twice. On the first pass, mark **who can change each fact**. On the second, cover one box with your hand. Which promises can you still keep? Losing telemetry, losing the notification service and losing the booking database have different consequences. Now imagine one disk holds all three.

#### How this course chose the prerequisites

[CMU’s distributed systems course](https://www.csd.cs.cmu.edu/course/15440/s26) expects systems and programming experience. [MIT 6.033](https://ocw.mit.edu/courses/6-033-computer-system-engineering-spring-2018/) connects operating systems, networks, naming, reliability and security. [NIST SP 800-145](https://www.nist.gov/publications/nist-definition-cloud-computing) defines cloud characteristics and service models. Provider guides such as [Google Cloud’s infrastructure training](https://cloud.google.com/learn/training/cloud-infrastructure) show how those ideas appear in actual services.

The sequence below is a teaching choice. Protocol documents define what peers can expect. Product manuals describe particular implementations. A lab tells you what happened under its own conditions. Keep these claims separate in your notes. The student platform supplies examples. You can substitute an inventory or ticketing service without changing the principles.

#### Terms to look up as you read

| Term | Meaning in this book |
|---|---|
| Host, process, thread | A host provides resources. A process owns memory and other resources. Its threads can share them. |
| Client, server, instance | A client asks for a paper. One running copy of the server handles the request. |
| Socket, port, connection | A program communicates through a socket. The port helps select a service. A connection links two endpoints. |
| API, endpoint, payload | The API defines the contract. `GET /papers/1` is one endpoint. The paper data is the payload. |
| Proxy, origin, downstream | A proxy forwards requests. The origin serves the source content. A downstream service receives calls from the component you are examining. |
| State | Information that affects later behavior. A booking must survive restart. A disposable cache can be rebuilt. |
| Transaction | A group of changes that commit together or roll back within a defined boundary. |
| Replica, backup | A replica follows changes. A historical backup can recover data after a bad change spreads. |
| Queue, worker, backlog | The queue holds work. Workers process it. The backlog counts unfinished work within a stated boundary. |
| Timeout, deadline, retry | A limit on one wait, the latest acceptable finish, and another attempt after an uncertain or failed outcome. |
| Throughput, latency, concurrency | Completions per second, time per operation, and work in progress at once. |
| Saturation, bottleneck, headroom | Work waits or gets rejected, a resource limits capacity, or spare capacity remains. |
| Invariant, trade-off, failure domain | A condition that must hold, a benefit with a cost, and a group that can fail together. |
| Instrumentation, telemetry, baseline | Where you measure, what you collect, and the reference for comparison. |

#### A few terminal skills you will use immediately

A shell starts programs with arguments, a working directory and environment variables. Relative paths start in that directory. Standard output carries ordinary results. Standard error carries diagnostics. A command also returns an exit status, usually zero for success. Read it before another command replaces it.

```sh
mkdir booking-notes && cd booking-notes
printf '%s\n' ok timeout ok > outcomes.txt
pwd
sort outcomes.txt | uniq -c
grep denied outcomes.txt
echo "$?"
```

The pipe sends sorted lines to `uniq`, which counts adjacent equal lines. Expect two successes and one timeout. `grep` returns 1 for no match. A missing input file gives an error instead. The `>` operator replaces a file. Quote paths that may contain spaces. A pipeline normally reports the last program’s status in a basic shell. Check upstream errors before trusting an empty report. For more practice see [MIT’s Missing Semester](https://missing.csail.mit.edu/2026/).

Keep a notebook with four columns. Write your prediction, the observation, a competing explanation and the smallest test that separates them. Record versions and input sizes. One well explained failure is enough to move on.
