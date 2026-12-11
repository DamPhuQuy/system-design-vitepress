
<a id="sec-0-4"></a>

### 0.4. Concurrency, memory and I/O from first principles

For a reproducible double booking and an explanation of which state the threads share, jump to [process and thread scope](#process-scope).

[Part 0](#sd-0) · [Contents](#contents)

A server can make progress on request B while request A waits for the database. That is **concurrency**. If two cores run A and B at the same instant, there is also **parallelism**. Waiting and computation call for different choices.

#### Threads, tasks and shared state

An operating system thread has its own execution position, registers and stack. [Threads in a process](https://man7.org/linux/man-pages/man7/pthreads.7.html) normally share the address space and file descriptors. A stack-local variable can point to a shared heap object. Giving each handler its own stack therefore provides no isolation for that object. Separate processes usually isolate ordinary memory but can still race through a database, file or shared mapping.

Consider two handlers reserving the last seat. Each reads 1, passes the availability check and stores 0. Both return success. The final counter is nonnegative, yet the system promised two seats. The invariant concerns the counter **and** the accepted reservations. Checking only the counter after a test misses the bug.

A *critical section* contains operations that must appear indivisible to competing participants. A mutex can protect the check, decrement and in-memory reservation record if every participant uses the same lock. For multiple processes, enforce the invariant where all writers meet, often through a conditional database update within a transaction. A lock in each application replica leaves the copies free to disagree.

| Primitive | Appropriate use | Common mistake |
|---|---|---|
| Mutex or monitor | Give one owner exclusive access to shared state | Protect only the assignment and leave the earlier decision outside |
| Atomic read-modify-write | Update one supported value indivisibly, possibly comparing against an expected value | Assume several separate atomic operations compose into a transaction |
| Semaphore with $k$ permits | Bound concurrent access to a resource | Assume it limits requests per second, or leak permits on errors |
| Condition variable | Sleep until a protected predicate may hold | Treat a wakeup as proof. Recheck the predicate in a loop under the lock |
| Bounded queue | Transfer work and limit waiting items | Leave producer tasks or item sizes unbounded elsewhere |

Correctness also requires **visibility**. Compilers and processors can reorder operations subject to the language memory model. In Java, releasing a monitor happens-before a subsequent acquisition of that monitor. Writing a volatile field happens-before a subsequent read of that field as defined by the [Java Memory Model](https://docs.oracle.com/javase/specs/jls/se21/html/jls-17.html). These relationships let a reader rely on earlier writes when data is published correctly. A volatile `count++` still combines a read and a write that can interleave. Use an atomic increment for an independent counter or protect the full invariant. See the [Java concurrency package's memory consistency rules](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/package-summary.html).

The smallest correct lock can still protect too much work. Avoid holding it across slow remote calls when you can reserve state briefly and reconcile later. If one task holds lock A while waiting for B and another holds B while waiting for A, neither can progress. Acquire multiple locks in a consistent order. Also check pool dependencies. Every worker in a fixed pool can block waiting for child jobs submitted to that same exhausted pool. Starvation differs from deadlock because other work continues.

Two threads updating distinct counters may be correct and still slow if those counters share a cache line. Each write can invalidate another core's cached copy. Investigate [false sharing](https://docs.kernel.org/kernel-hacking/false-sharing.html) only after measurements implicate contention. Per-thread counters with periodic aggregation can help if approximate snapshots are acceptable.

#### How a runtime waits for I/O

A blocking socket [read](https://man7.org/linux/man-pages/man2/read.2.html) can put its calling OS thread to sleep until data, end of stream, an error or an interruption. A successful read can return fewer bytes than requested. TCP supplies an ordered byte stream. Keep partially received frames until the application protocol says they are complete.

A nonblocking socket can report that it would block. Retrying in a tight loop wastes CPU. A readiness facility such as Linux [epoll](https://man7.org/linux/man-pages/man7/epoll.7.html) lets a thread wait for events on many descriptors. The loop attempts the operation when signaled, consumes whatever is available and saves unfinished state. Readiness can change before the call, so handle a would-block result again. With edge-triggered notification, follow the API's draining and rearming rules to avoid missing further progress.

A completion API instead reports the result of an operation already submitted. In either model a runtime can expose a future or an awaitable. Seeing `async` in source code tells you little about the implementation underneath. A file API may submit blocking work to a thread pool. A database library may still own one connection for each active query.

In a cooperative event loop, a coroutine can suspend at an await point and let another task run. Awaiting an already completed result may continue immediately. A long synchronous computation on the loop delays every task assigned to it. Move blocking calls to a bounded executor when the library lacks a suitable asynchronous API. For CPU-heavy work, choose a parallel execution mechanism your runtime supports. In ordinary GIL-enabled [CPython](https://docs.python.org/3/library/threading.html), threads can overlap many blocking operations but generally cannot execute Python bytecode in parallel within one interpreter. Native extensions and free-threaded builds can behave differently.

On the JVM, platform threads generally map to OS threads. [Virtual threads](https://docs.oracle.com/en/java/javase/25/core/virtual-threads.html) let the runtime schedule many Java threads on a smaller set of carrier threads. During many blocking operations a virtual thread can unmount, freeing the carrier. Some operations can still occupy a carrier. Check the JDK version and profile the workload. Virtual threads suit many independent waits. They leave CPU capacity and database limits unchanged. Limit scarce resources directly, for example with permits around external calls.

<a id="runtime-bridge"></a>

#### From Linux readiness to a Java handler

**Choose one implementation for your first run.** If you use Spring MVC with blocking JDBC, start with the carrier experiment. If you use WebFlux or Vert.x, start with the two-route event-loop test. If you are still learning basic scheduling, [continue to the single-thread race](#single-thread-race) and return here when you can explain why a task might wait even on an idle CPU.

A student opens a slow report. At the same time, a different student asks for a tiny health response. Why might the second request wait for the first when the machine is almost idle? Find the thread that must run the next step of each request. They may need the same thread.

**Follow a socket through Netty.** Consider Spring WebFlux served by Reactor Netty, or an ordinary event-loop handler in Vert.x. Both can use Netty underneath. WebFlux also supports other servers. Verify which server, transport and executor your application actually uses.

1. Linux receives bytes and makes a socket readable. A waiting poller can learn that the socket is ready. Linux has no concept of a complete booking request at this point.
2. With Netty’s native Linux transport, an event loop can wait through `epoll`. With Java NIO transport, the loop uses a Java selector whose Linux implementation may itself use `epoll`. Seeing `epoll_wait` in a stack cannot distinguish those two paths.
3. A Netty channel normally stays assigned to one event loop while registered. Many channels share the loop. The loop handles ready I/O and scheduled tasks. The channel pipeline turns bytes into protocol messages, possibly across several reads. A handler can run on the loop or be dispatched elsewhere.
4. A nonblocking database client can submit work, register how to handle the result and return control. The loop can now serve other sockets. When the result arrives, the appropriate callback continues the request. Check executor changes before assuming the callback runs on the original thread.
5. The response can also wait. A slow reader can fill outbound buffers. Respect write readiness and bound buffered bytes. Reactive demand helps only where each stage honors it. A large intermediate list or an unbounded queue can still exhaust memory.

A loop asleep in a selector with nothing ready is usually healthy. A loop asleep inside a synchronous JDBC call cannot dispatch the other ready channels assigned to it. A 200 ms call can delay an unrelated handler that becomes runnable 10 ms later by roughly 190 ms, even before queueing. A 200 ms CPU loop creates much the same delay with a different CPU profile.

See [Netty EventLoop](https://netty.io/4.1/api/io/netty/channel/EventLoop.html), [native transports](https://netty.io/wiki/native-transports.html), [Spring WebFlux concurrency](https://docs.spring.io/spring-framework/reference/web/webflux/new-framework.html) and the [Vert.x Core manual](https://vertx.io/docs/vertx-core/java/).

#### Find the blocking line in framework code

Suppose `repo.load(id)` uses JDBC, returns a non-null report and can wait for a connection. Which thread evaluates the argument to `just`?

```java
// WebFlux handler called on an event loop
return Mono.just(repo.load(id));
```

Java evaluates the argument before calling `just`. Adding a scheduler downstream cannot move a call that already happened. Even `fromCallable` alone only defers the call. Without a scheduler change, subscription may still execute it on the loop.

```java
// jdbcWorkers is a shared, bounded Scheduler owned by the application.
return Mono.fromCallable(() -> reportService.loadInTransaction(id))
           .subscribeOn(jdbcWorkers);
```

Create the scheduler once, for example with `Schedulers.newBoundedElastic(8, 32, "reports")`, and dispose it on shutdown. For this Reactor factory the queue cap is **per backing thread**. It cannot enforce a global queue limit of 32. Use explicit admission control if the whole service needs one bound. Handle rejection, limit queue age and set database timeouts. A reactive timeout can fire while the driver still holds a connection. See the [Reactor blocking-call FAQ](https://projectreactor.io/docs/core/release/reference/faq.html) and [scheduler factory contract](https://projectreactor.io/docs/core/release/api/reactor/core/scheduler/Schedulers.html).

For imperative Spring JDBC, call a proxied transactional service **inside** the scheduled work so the transaction starts on the worker. A transaction bound to the original thread does not automatically follow the hop. Reactive transactions use Reactor context and a compatible reactive transaction manager. Check trace and security context propagation too. A later operator may execute on the worker that emits its input. Record the thread at the actual call site. See [Spring transaction semantics](https://docs.spring.io/spring-framework/docs/current/javadoc-api/org/springframework/transaction/annotation/Transactional.html).

In an ordinary Vert.x event-loop context, use a nonblocking client or submit a short blocking call to a worker executor. For example, with a shared `WorkerExecutor` named `reports` and independent, thread-safe loads, the callable overload returns a future.

```java
return reports.executeBlocking(() -> repo.load(id), false);
```

The caller can attach success and failure handlers and return to the loop. The completion runs on the original Vert.x context. The `false` argument allows parallel execution of work submitted from that context. With ordered execution, calls from the same context can serialize even with idle workers. Keep ordering if the operations depend on it. Never access mutable event-loop-owned state from a worker without a safe handoff. Limit admitted work independently of pool size. See the [Vert.x WorkerExecutor contract](https://vertx.io/docs/apidocs/io/vertx/core/WorkerExecutor.html).

A fully nonblocking path is another option when your driver and transaction requirements support it. If most of a service already uses blocking libraries, a thread-per-request design may be easier to operate. Compare implementations at the same arrival rate, connection cap and correctness requirements.

#### What Project Loom changes at the OS boundary

In a conventional OpenJDK deployment, Linux schedules native threads. The JVM schedules virtual threads onto platform threads called **carriers**. While a virtual thread executes Java code, it is mounted on a carrier. Its Java identity remains stable if it later resumes on a different carrier.

Consider an imperative handler actually running on a virtual thread. With a supported JDK socket read, the runtime can try the read, arrange for readiness notification when it would block, park the virtual thread and unmount it. The JVM retains the suspended execution state. A carrier can run another virtual thread. Once the socket becomes ready, the waiting virtual thread can become runnable, remount and retry. The caller sees an ordinary sequential method. Underneath, a Linux poller may serve many sockets. The details vary by JDK and operation.

Three resources can remain occupied independently.

| Resource | What frees it? | What can still go wrong? |
|---|---|---|
| Carrier | The virtual thread unmounts or finishes | Long CPU work, some blocking operations or pinning can occupy carriers |
| Application lock | The owning code releases it | A parked owner may still serialize every waiter |
| Database connection | The borrower returns it | Thousands of cheap virtual threads can wait behind ten expensive connections |

**Pinning** means the JVM cannot unmount a virtual thread at a point where it would otherwise do so. Distinguish this from CPU execution and from operations such as some filesystem calls that can block an OS thread and may prompt scheduler compensation. A virtual thread per task removes the need to pool virtual threads just to reuse them. Keep separate bounds on memory, active downstream calls and queued work.

| HotSpot version | What to check |
|---|---|
| JDK 21–23 | Blocking inside a `synchronized` region can pin a carrier. On JDK 21, a targeted lab run with `-Djdk.tracePinnedThreads=full` can show the stack. Investigate frequent, long waits before changing a lock. |
| JDK 24 and later with JEP 491 | Ordinary monitor ownership no longer causes this pinning. Native or foreign code that calls back into blocking Java can still pin. The old tracing property has no effect in this implementation. Use the JFR event where available. |

An upgrade can free a carrier while the application still holds the monitor. A waiter needing that same monitor must still wait. Moving a remote call outside the lock changes semantics. Recheck the protected invariant and reconcile any change during the call.

A Spring Boot virtual-thread setting affects supported executors and integrations. A Netty callback that still runs on a platform event-loop thread can still block that loop. Check `Thread.currentThread().isVirtual()` and the current thread name at handler entry, pool checkout and completion in a sampled lab trace. A carrier ID is unsuitable as a request identifier. See [JEP 444](https://openjdk.org/jeps/444), [JEP 491](https://openjdk.org/jeps/491), [Oracle’s JDK 25 guide](https://docs.oracle.com/en/java/javase/25/core/virtual-threads.html) and [Spring Boot task execution](https://docs.spring.io/spring-boot/reference/features/task-execution-and-scheduling.html).

#### Lab. Separate carrier starvation from lock contention

Save this as `Carrier.java`. Run on a full JDK 21, then repeat on JDK 25 if available. Restrict the scheduler to one carrier **only for this experiment**. The main platform thread starts a sleeper, waits until it enters the test section and then starts a probe on another virtual thread.

```java
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.atomic.AtomicLong;

class Carrier {
    static final Object lock = new Object();
    static final CountDownLatch entered = new CountDownLatch(1);
    static final AtomicLong result = new AtomicLong();

    static void pause() {
        entered.countDown();
        try {
            Thread.sleep(800);
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
        }
    }

    public static void main(String[] args) throws InterruptedException {
        boolean hold = !args[0].equals("free");
        boolean need = args[0].equals("shared");
        Thread sleeper = Thread.startVirtualThread(() -> {
            if (hold) {
                synchronized (lock) { pause(); }
            } else {
                pause();
            }
        });
        entered.await();
        long start = System.nanoTime();
        Thread probe = Thread.startVirtualThread(() -> {
            if (need) {
                synchronized (lock) { result.set(System.nanoTime() - start); }
            } else {
                result.set(System.nanoTime() - start);
            }
        });
        probe.join();
        sleeper.join();
        System.out.println(args[0] + " probe ms = " + result.get() / 1_000_000);
    }
}
```

```sh
java -version
for mode in free held shared; do
  java -Djdk.virtualThreadScheduler.parallelism=1 \
       -Djdk.virtualThreadScheduler.maxPoolSize=1 Carrier.java "$mode"
done
```

Measure the printed probe delay. Total program duration always includes the sleeper. Predict the ordering before running.

| Mode | Probe needs the lock? | Expected on JDK 21 | Expected with JEP 491 |
|---|---|---|---|
| `free` | No, sleeper holds nothing | Short | Short |
| `held` | No, sleeper holds the monitor | Near remaining sleep | Short |
| `shared` | Yes, same monitor | Near remaining sleep | Near remaining sleep |

Repeat under low background load. Timings depend on scheduling. For a second intervention, allow two carriers. On JDK 21 an independent probe can then run during the pinned sleep. The shared probe still needs the lock. Explain why adding carriers masks one delay and leaves the other intact.

#### Diagnose a real event loop

Use a disposable WebFlux application on Reactor Netty or a Vert.x event-loop route. Provide a fast route returning a constant and a slow route that waits 100 ms. First use a timer that completes asynchronously. Next replace it with `Thread.sleep(100)` directly in the loop callback. Finally move that blocking call to a bounded worker. Keep the payloads and load fixed. Remove the deliberate blocking route afterward.

1. Verify the callback threads. Arrange for both routes to use the same loop in the lab, or group observations by loop. Use separate client connections so one busy HTTP/1.1 connection cannot explain the result.
2. Schedule fast requests independently of slow completions. Record intended starts, actual starts, completions, errors, fast-route p99 and slow-route throughput. Start below ten slow calls/s per tested loop. A serialized 100 ms sleep alone consumes one loop’s entire time at ten calls/s.
3. Schedule short periodic work on the tested loop and record the delay between intended and actual execution with a monotonic clock. Collect repeated thread dumps during the slowdown. A single sample inside the selector proves little.
4. Repeat with CPU work in place of the sleep. Then slow the database with the loop free. Use the observations below to tell the cases apart. If offloading improves the fast route while worker queue age grows, report both outcomes.

| Hypothesis | Supporting observation | Countercheck |
|---|---|---|
| Blocking on the event loop | Loop delay rises, repeated loop stacks show JDBC, sleep or a lock, CPU may stay low | Offload only that call. Check whether loop delay falls at unchanged offered load |
| CPU saturation or throttling | Loop delay rises, runnable work accumulates, hot stacks or cgroup throttle time rise | Reduce computation per request or vary the quota in isolation |
| Exhausted database pool | Loop delay stays low, checkout wait rises while active leases approach the cap | Split checkout wait, SQL time and total lease time. Inspect lock waits before enlarging the pool |
| Virtual-thread pinning | Slow independent work coincides with long pinning events and scarce available carriers | Compare the independent and shared probes. A shared-lock delay alone cannot establish pinning |

For a JVM you control, check `jcmd PID help` first. A platform-thread dump helps locate a blocked loop. For virtual threads on a supporting JDK use `jcmd PID Thread.dump_to_file -format=text /private/path/threads.txt` with a fresh protected path. Inspect a short Java Flight Recorder recording for `jdk.VirtualThreadPinned`. Check event enablement and duration thresholds before interpreting an empty recording. Correlate the stacks with probe delay, CPU and pool wait. See the [JDK diagnostic command guide](https://docs.oracle.com/en/java/javase/25/docs/specs/man/jcmd.html).

**Transfer test.** A teammate enables virtual threads. A cheap route still stalls whenever a PDF report runs. Show which thread executes the expensive line, which resource stays occupied, and one change that improves the cheap route without hiding rejected work or increasing database overload. If you cannot locate that line from the evidence, identify the next measurement before changing the architecture.

<a id="single-thread-race"></a>

#### Lab. Reproduce a race on one thread and release a permit on timeout

Run the following with Python 3.11 or later. Predict the number of accepted reservations and the final counter. Then predict whether another caller can enter after the timeout. The yield between check and write deliberately makes a race easy to reproduce.

```python
if not __debug__:
    raise RuntimeError("Run this exercise without -O or PYTHONOPTIMIZE so its assertions execute")

import asyncio

async def reserve_pair(protect):
    remaining = 1
    lock = asyncio.Lock()

    async def check_and_write():
        nonlocal remaining
        seen = remaining
        if seen == 0:
            return False
        await asyncio.sleep(0)
        remaining = seen - 1
        return True

    async def reserve():
        if protect:
            async with lock:
                return await check_and_write()
        return await check_and_write()

    accepted = await asyncio.gather(reserve(), reserve())
    return sum(accepted), remaining

async def main():
    unsafe = await reserve_pair(False)
    safe = await reserve_pair(True)
    print("accepted, remaining", unsafe, safe)
    assert unsafe == (2, 0)
    assert safe == (1, 0)

    permit = asyncio.Semaphore(1)
    never_set = asyncio.Event()
    try:
        async with asyncio.timeout(0.05):
            async with permit:
                await never_set.wait()
    except TimeoutError:
        print("deadline expired")

    async with asyncio.timeout(1):
        async with permit:
            print("permit available again")

asyncio.run(main())
```

Both unprotected tasks copy 1 before either writes. The lock makes the second task observe 0. The semaphore context releases its permit when cancellation unwinds the first block. Move the lock inside the assignment alone and predict the result. Both callers can still decide using stale state. In production, keep the protected work short. The deliberate yield is a test device.

A timeout usually initiates cancellation or stops waiting. It cannot retract bytes already sent or undo a committed transaction. [Python task cancellation](https://docs.python.org/3/library/asyncio-task.html) takes effect at an opportunity for the task to handle it. Release resources in `finally` or context managers and normally propagate cancellation after cleanup. A timeout can take longer than its nominal duration if cleanup runs slowly or the loop is blocked. In Java, [Future.cancel](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/Future.html) may request interruption. Running code must cooperate. Check driver support for query cancellation before returning a busy connection to a pool.

Use one end-to-end deadline. For local elapsed time, compute remaining budget as $\max(0,D-t_{now})$ on the same monotonic clock as deadline $D$. Reserve cleanup time and bound each dependency by what remains. Across machines, propagate a supported deadline or adjusted remaining duration. A raw monotonic timestamp has no portable shared origin. Include time waiting for a permit. If an abandoned request might already have changed remote state, use an operation ID to reconcile before retrying.

#### Size worker and connection pools separately

Suppose the service receives 120 requests/s. Each uses 5 ms of application CPU and holds one database connection for 40 ms. At steady load, with one visit per request, CPU demand is $120\times0.005=0.6$ CPU-seconds/s. Average occupied connections are $120\times0.040=4.8$. This is Little's law applied to connection occupancy. Measure from successful checkout through return. Track the wait for checkout separately.

Five connections would run at about 96% mean occupancy under those assumptions. A burst or a slow query can create a long wait. If a handler holds the connection for an extra 60 ms during an unrelated HTTP call, mean occupancy demand rises to $120\times0.100=12$. Returning the connection earlier, where transaction boundaries permit it, can save more capacity than adding threads. Retest because database service time can rise with concurrency.

Include every replica. Eight app processes with a pool cap of 20 can demand 160 connections before migrations, workers or rolling deployment overlap. Set an aggregate budget that leaves operational room. In [Java's ThreadPoolExecutor](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/ThreadPoolExecutor.html), an unbounded queue can keep work waiting after core threads are busy, so a higher maximum thread count may never help. Choose queue capacity, rejection behavior and a bound on queue age together. Track active workers, queue age, rejection rate, connection wait and actual hold time.

#### JVM memory, garbage collection and diagnosis

The JVM allocates many objects on a managed heap. A tracing garbage collector starts from roots such as live thread references and static fields, follows references and identifies objects it can reclaim. An unbounded map that still points to old responses can exhaust the heap even when collection works correctly. Reachability differs from usefulness. Release files and connection leases explicitly, for example with Java's try-with-resources. Waiting for garbage collection can exhaust descriptors first.

Collectors differ in how much work they do concurrently and when they pause application threads. Many exploit the tendency of new objects to die young. Measure allocation rate, retained memory after comparable collections, pause frequency and duration, CPU spent collecting and application latency over the same windows. A rising heap between collections is normal. A rising post-collection baseline under a comparable steady workload deserves investigation. A pause can create a queue whose delay lasts beyond the pause. See [Oracle's garbage collection tuning guide](https://docs.oracle.com/en/java/javase/21/gctuning/introduction-garbage-collection-tuning.html).

The heap cap `-Xmx` covers only part of the process. Allow for thread stacks, class metadata, compiled code, native libraries, direct buffers and other memory charged to the cgroup. For example, a 1 GiB limit with 768 MiB of resident heap, 160 MiB of other resident charges and an additional 128 MiB burst reaches 1,056 MiB, exceeding the limit by 32 MiB before any reclaim. Count disjoint categories. Reserved virtual stack space is different from resident stack pages.

On a development JDK with attach permissions, use [jcmd](https://docs.oracle.com/en/java/javase/21/docs/specs/man/jcmd.html) against your own service. Run `jcmd PID help` to see available commands and their impact. Sample `Thread.print` several times to locate persistent waits. Inspect `GC.heap_info` alongside container memory and GC logs. Where enabled at startup, Native Memory Tracking and `VM.native_memory summary` can account for many JVM allocations. They may omit third-party native memory. Thread dumps can contain sensitive data, and heavier diagnostics can disturb the workload.

#### Check your reasoning

1. A service runs at 30% host CPU while requests queue. Does it need more cores?
2. A writer replaces a file successfully. An existing reader still serves the old content. Which experiment distinguishes an open handle from an application cache?
3. A request times out and releases a local semaphore. Can the remote operation still consume resources?
4. A test passes with one application process after adding a mutex. What must you test before adding a second replica?

**Answers**

1. Inspect per-thread CPU, cgroup throttling, runnable delay, pool waits, lock waits and downstream latency. A single saturated loop, a tight quota and a blocked connection pool can all look similar in a host average. Extra cores help only some of those cases.
2. Compare the device and inode of the reader's open descriptor with a fresh open of the path. Read through both handles in a controlled test. If the old descriptor still names the previous object, reopening can change the result. If both see new bytes, inspect higher caches and the path the service actually uses.
3. Yes. The remote service may continue after the client stops waiting. Check active remote work and whether cancellation reached it. Bound work at the owner, too.
4. Send concurrent reservations through separate processes against the same authoritative store. Verify accepted identities and remaining capacity together, including retries after an ambiguous response. A process-local mutex cannot coordinate independent replicas.

For a deeper treatment, [Arpaci-Dusseau and Arpaci-Dusseau, *Operating Systems: Three Easy Pieces*](https://pages.cs.wisc.edu/~remzi/OSTEP/), covers virtualization, concurrency and persistence. Revisit Chapter 3 here to quantify waiting, Chapter 7 for transactional invariants and Chapters 15 through 17 to connect runtime symptoms to service measurements.

<a id="process-scope"></a>

#### Processes, threads, and the scope of shared state

An OS process is a protected execution environment: it has a virtual address space, credentials, open file descriptors, signal state, and one or more threads. A thread is a schedulable execution path inside that process. It has its own program counter, register state, and stack, but threads in the same process can address the same heap and usually use the same descriptor table. A local variable on a stack may still hold a pointer to a shared object. Stack-local does not mean thread-private if the reference escapes.

Starting a process usually creates or asks a supervisor to create a separate address space, then loads a program and initializes its runtime. On Unix, a common path is [`fork`](https://man7.org/linux/man-pages/man2/fork.2.html) followed by [`execve`](https://man7.org/linux/man-pages/man2/execve.2.html); other launch mechanisms exist. After `fork`, pages can initially be shared using copy-on-write, but an ordinary later write by one process does not update the other process's private view. A new OS thread starts with a separate stack and execution state inside the existing address space. Thread creation is usually lighter than process creation, but both have allocation, bookkeeping, scheduling, and cleanup costs. Do not infer safe capacity from the fact that a thread is “cheap.”

The [Linux scheduler](https://man7.org/linux/man-pages/man7/sched.7.html) schedules runnable OS threads onto logical CPUs. A **context switch** saves enough execution state for one thread to resume later and restores another's state. A switch can follow blocking, preemption, or a scheduling decision. It may disturb CPU caches and translation lookaside buffers, but the cost depends on hardware, kernel, address-space changes, and workload. It is not a fixed number that can be added to every request. Neither a sleeping thread nor a runnable thread waiting its turn consumes CPU while waiting. A runnable thread accumulates CPU time only while scheduled. Spinning can consume an entire core. A thread waiting to acquire a mutex may be runnable briefly, blocked, or spinning depending on the implementation and contention. Measure the state instead of inferring it from thread count.

Use the process model when fault containment, separate resource limits, independent deployment, or address-space isolation matters. Use threads or runtime tasks when shared memory and lower-cost coordination are useful. Neither choice isolates a shared database row. A process can race with another process through a database, file, socket, shared-memory mapping, or external API. Threads can communicate through shared memory, but they still need a protocol that says who may read or change each value and when.

| Boundary | Typical coordination | What it does not guarantee |
|---|---|---|
| Threads in one process | Mutex, monitor, atomic variable, condition variable, queue | Safety for another process that does not share the lock |
| Separate processes on one host | Pipe, Unix socket, message queue, file lock, shared-memory protocol | Agreement with another host or an external database writer |
| Application replicas | A shared authoritative database, distributed lock service, or message broker with a stated protocol | Exactly-once external effects or correctness for writers that bypass the protocol |
| Database sessions | Constraints, conditional writes, transactions, row locks, or serializable execution | A result for a client that lost the commit reply unless it can reconcile the operation |
| External side effect | Provider idempotency key, durable outbox and replay policy, or reconciliation | A global atomic transaction unless both systems actually participate in one |

For a booking invariant, a process-local mutex can serialize handlers in one process. It cannot stop a second replica. A unique database key can prevent duplicate `(class, student)` rows, but it cannot alone coordinate a seat counter unless the inventory update and insert are atomic together. An operation ID can let a retry find the outcome after a lost response. An outbox can preserve the intent to send a confirmation in the same database transaction; the email provider may still receive a duplicate if delivery succeeds and its acknowledgment is lost. Pick the coordination point that every relevant writer shares, and identify remaining failure boundaries.

#### Data races, logical races, and safe publication

Concurrency is not itself a bug. A **data race** in Java is a pair of conflicting accesses to the same variable that are not ordered by a happens-before relationship. At least one access writes. The Java Language Specification defines this in [§17.4](https://docs.oracle.com/javase/specs/jls/se21/html/jls-17.html). A **logical race** is a decision that becomes wrong because another operation changes relevant state between observation and effect. A logical race can exist even when each individual access is atomic and visible. Conversely, a program can have a data race on a statistic that does not affect a business invariant, though it remains unsafe Java code and may have surprising results.

Consider `if (remaining.get() > 0) { remaining.set(remaining.get() - 1); }` on an `AtomicInteger`. Each `get` and `set` is atomic, but the pair is not one operation. Two callers can both observe one, both decide to proceed, both store zero, and both accept. That is a check-then-act logical race with no torn integer read. Replacing the pair with `getAndUpdate` still only updates the counter; it does not atomically insert an enrollment in a separate table. Protect the full invariant with a lock shared by every participant or move the decision to an atomic database operation/transaction.

The language memory model determines what values a thread is allowed to observe. In Java, synchronization actions create happens-before edges. Program order within one thread, releasing a monitor before another thread acquires that same monitor, a volatile write before a subsequent read of that field, and a successful thread-start handoff are examples. Happens-before is transitive. If a thread constructs an object and then publishes its reference through a volatile field or under a lock that the reader also acquires, the reader can rely on the writes ordered before publication. `final` fields have additional initialization guarantees when the object does not escape during construction. See the [JLS rules](https://docs.oracle.com/javase/specs/jls/se21/html/jls-17.html) and the [Java concurrency package memory consistency properties](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/package-summary.html).

**Safe publication** means a reference becomes reachable by another thread through a handoff that carries the required visibility guarantees. Common choices include a final field in an immutable object published before threads start, a volatile or atomic reference, a synchronized accessor, or a thread-safe queue. Merely assigning an ordinary shared reference and hoping that the reader sees the object's initialized fields is not a publication protocol. Prefer immutable values when they fit: construct a complete snapshot, publish one reference, and replace the snapshot as a unit. If readers must mutate shared state, define ownership or synchronization explicitly.

`volatile` gives visibility and ordering for a field under the memory model; it does not make a compound action such as `count++` indivisible. `AtomicInteger.incrementAndGet()` makes that counter update indivisible, but it does not protect a relationship between that counter and a separate collection. A mutex can protect a multi-step invariant, but only code using the same mutex participates. Correctly synchronized Java programs have a stronger reasoning property: their executions appear sequentially consistent under the JMM's data-race-free guarantee. That is why adding `volatile` to every field is not a substitute for a synchronization design.

Keep two kinds of experiment separate. A barrier can **deterministically force an interleaving**: both callers read the available seat, then both are released to act. It proves that the check and effect are not one indivisible business operation. The barrier itself establishes visibility for the values it hands across, so this is not a weak-memory test. A weak-memory or unsafe-publication failure concerns which writes another core may observe without a valid handoff. It may depend on compiler optimization, processor, JIT warmup, and timing; a stress test that never sees a stale value does not prove the code safe. Use the language model and a recognized concurrency-testing tool for that question. The attached exercise intentionally demonstrates the deterministic logical race and a correct publication mechanism, not a flaky stale-read outcome.

#### Deadlock, starvation, and practical evidence

A **deadlock** is a cycle of participants waiting for resources held by one another, with no participant able to make progress. A familiar two-lock cycle is: thread A holds lock 1 and waits for lock 2; thread B holds lock 2 and waits for lock 1. The classic necessary conditions are mutual exclusion, hold-and-wait, no forced preemption, and a circular wait. A consistent lock order removes circular wait for those locks. Alternatives include reducing nested locks, using a single owner or queue, or using timed acquisition and a recovery path. A timeout alone does not repair partially changed shared state; make rollback/reconciliation explicit.

**Starvation** means a participant waits indefinitely or for an unacceptable time while other work continues. A hot lock, unfair admission, priority inversion, or a continuously busy executor can starve a task without a deadlock. A thread pool can create a dependency deadlock when every worker blocks waiting for child jobs queued to that same pool. A bounded queue limits waiting work only if the producer also handles rejection or backpressure. Record oldest-item age as well as queue length; a short queue containing one hour-old task is not healthy.

Use observations that name the boundary. On Linux, `ps -L -p PID -o pid,tid,stat,pcpu,wchan:24,comm` shows per-thread state and CPU; `pidstat -wt 1` can show context switches and thread activity when sysstat is installed. `/proc/PID/task/TID/stack` shows a kernel stack when supported and permitted. Use a runtime or user-space profiler for application frames. On a JVM, take several thread dumps during the incident, not one. Repeated identical blocked stacks support a persistent wait; a single dump can catch a normal pause. On a service trace, time admission, worker start, connection checkout, SQL execution, lock wait, commit, and response separately. Account for both execution and waiting along the critical path. Avoid counting overlapping intervals twice, including a lock wait already inside a SQL span.

For a database-backed request, record the age and size of worker queues, active workers, connection checkout wait, active and idle leases, connection hold time, SQL time, lock wait, transaction age, and serialization/deadlock retries. Compare the application thread's state with database activity. If checkout wait rises while the pool is fully leased, more application threads may only add waiters. If the database shows a lock blocker, increasing the pool can intensify contention. If app CPU is saturated or a cgroup quota is throttling it, shorter database time will not remove that bottleneck. Make one controlled change and repeat at the same offered load and operation mix.

#### Lab. Force a logical race, then inspect process scope

Run these commands from the extracted companion directory with Python 3.11+ and a full JDK 21.

```sh
python3 04-runtime/process_scope.py
java 04-runtime/RuntimeLab.java
```

The runnable lab in the companion (`04-runtime/README.md`) uses Java 21 source-file mode and Python's standard library. First, it uses two atomic reads and a rendezvous before the writes. This reliably demonstrates a check-then-act race without relying on a rare scheduler interleaving. Then it protects the whole decision with one shared lock and compares two per-thread locks, a negative control that looks protective but is not. The process exercise changes a child process's private value and sends a result through a queue: the parent retains its own value, while explicit IPC carries the child's result.

Before running it, predict the accepted count and final seat count in each Java mode. The correct mode should accept one caller. The broken modes should expose two successful decisions for one seat, even though the atomic value never becomes negative. Explain why the rendezvous demonstrates a logical race and why it cannot demonstrate weak-memory visibility: its latches intentionally create synchronization edges. The safe-publication example uses an atomic reference to publish an immutable snapshot. Do not add a plain-field spin test and interpret a pass as proof; its failure is not guaranteed on a particular machine.

**Scope transfer.** Replace the two Java threads with two processes, then with two application replicas. Which lock remains shared? Which object can all writers use as the authority? In the database version, use a conditional update such as `UPDATE classes SET seats_left = seats_left - 1 WHERE id = ? AND seats_left > 0 RETURNING id`, then insert the enrollment in the same transaction and roll back if the insert fails. Check the affected-row count. Finally drop the reply after commit and retry with the same operation ID. The row update protects the seat; the operation ID lets the caller discover the outcome. Neither replaces the other.
