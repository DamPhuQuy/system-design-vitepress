
<a id="sec-4-4"></a>

### 4.4. What do 10,000 connections cost?

A process has its own address space. Threads in the process share a heap and have their own stacks and execution contexts. Concurrency lets several tasks make progress or wait during the same period. Parallelism runs work simultaneously. One core can serve many waiting sockets, but video encoders on that core still divide the available CPU time.

On Linux, the kernel handles TCP handshakes and queues established connections for `accept`. Each accepted socket normally costs the application a file descriptor (FD). Work may then queue at the executor, database pool, or a lock. Increasing the listening backlog affects the accept queue. Linux separately limits incomplete handshakes. Find the first queue that grows and measure how long work waits there. See [listen(2)](https://man7.org/linux/man-pages/man2/listen.2.html).

| Model | How it handles work | What to watch |
|---|---|---|
| Platform threads and blocking I/O | A call can occupy a thread for the entire wait | A pool can run out of threads with CPU idle. Track busy threads, queue length, and job age |
| Event loop and nonblocking sockets | A multiplexer such as `epoll` reports ready descriptors. The loop does some work and yields | Blocking calls and long computations delay other sockets. Measure loop lag and move expensive work elsewhere |
| Java virtual threads | The runtime can release the carrier thread during supported waits | Tasks still compete for database access and RAM. Limit concurrency at each resource |
| Separate CPU workers | Heavy jobs wait for workers sized to the CPU budget | The oldest pending job may keep aging while HTTP replies stay fast |

Read readiness may mean only a few bytes or EOF. Nonblocking code must handle partial reads, partial writes, and operations that temporarily cannot proceed. See [Linux epoll(7)](https://man7.org/linux/man-pages/man7/epoll.7.html).

Trace the same blocking call through [Netty, WebFlux, Vert.x and JVM carriers](#runtime-bridge). The paired probe there separates waiting for a carrier from waiting for an application lock.

Java's [newFixedThreadPool](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/Executors.html) leaves the task queue unbounded. The 200-worker example in stage 6 of the slides can therefore hold many accepted sockets. If each handler owns a long session, session 201 can wait a long time. A read timeout limits one wait. A client sending a trickle of bytes can still prolong the request. Bound the queue, total request time, and size. Close rejected sockets, count rejections, and cancel expired work. See [Oracle, Virtual Threads](https://docs.oracle.com/en/java/javase/26/core/virtual-threads.html).

For a proxy with 10,000 two-way sessions, each paired with a dedicated upstream socket, one process holding them all needs about 20,000 FDs plus listeners, logs, and headroom. With multiple workers, inspect the distribution and per-process limits. Multiplexing onto 200 shared upstream connections would change this estimate.

At 48 KiB of extra resident memory per pair, 10,000 pairs need about 469 MiB above baseline. Estimate the slope $(M_2-M_1)/(N_2-N_1)$ by measuring memory $M$ at several connection counts $N$ under comparable activity. Account separately for process memory and kernel buffers without double counting cgroup totals. Repeat with slow readers. Buffering every pending message can make memory per session grow over time.
