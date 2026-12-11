# Runtime and synchronization lab

This lab uses a full JDK 21 or newer in Java source-file mode and Python 3.8 or newer. It has no third-party dependencies.

## Predict first

The Java program starts with one seat and two callers.

- In the atomic check-then-act run, both callers read the available seat before either is released to write. Predict accepted count and remaining count.
- In the per-caller-lock negative control, each caller has a different lock. Predict whether that protects shared inventory.
- In the shared-lock control, both callers use the same monitor around the full check-and-update. Predict the result.
- The last run publishes one immutable snapshot through an `AtomicReference`. Explain which synchronization edge lets the reader observe initialized fields.

The first two modes deliberately produce two accepted claims for one seat. They use atomic integer operations, so this is a logical check-then-act race, not a torn access. The latches force the interleaving and also establish happens-before edges. The test therefore does not demonstrate stale reads or weak-memory behavior. A weak-memory failure is not guaranteed to appear in a stress run; reason from the Java Memory Model rather than treating a passing run as proof.

## Run

From this directory:

```sh
java RuntimeLab.java
python3 process_scope.py
```

Expected output (thread ordering may vary):

```text
atomic check-then-act: accepted=2 remaining=0
per-caller-lock negative control: accepted=2 remaining=0
shared-lock control: accepted=1 remaining=0
atomic-reference publication: version=8 title=ready
parent private value=1; child reported value=0 via queue
```

The process example uses the `spawn` start method so it does not depend on `fork` behavior. The child changes its own module-level value. The parent retains its value. The queue is explicit inter-process communication (IPC) carrying the child's result.

## Reason about the boundary

Replace threads with separate processes: neither monitor is shared. Replace them with two application replicas: a process-local lock still cannot coordinate both. Move the seat decision to the authoritative database using a conditional update and enrollment insert in one transaction. A uniqueness constraint protects duplicate student/class rows; the conditional inventory update protects the last seat. If a client loses the reply after commit, use a durable operation ID to look up that attempt's outcome. A database lock, idempotency key, and email-provider deduplication each address different boundaries.

Do not add an unsynchronized plain-reference polling test and conclude that safe publication is unnecessary if it passes. Such tests can be useful bug detectors on some runtime/hardware combinations, but they are not proofs. The Java Language Specification's happens-before and data-race rules are the basis for the memory-model claim: <https://docs.oracle.com/javase/specs/jls/se21/html/jls-17.html>.
