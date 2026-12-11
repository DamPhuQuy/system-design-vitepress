import java.util.concurrent.CountDownLatch;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

/** Run with: java RuntimeLab.java */
public class RuntimeLab {
    private static final class Snapshot {
        final int version;
        final String title;

        Snapshot(int version, String title) {
            this.version = version;
            this.title = title;
        }
    }

    private static void runForcedRace(boolean perCallerLock) throws InterruptedException {
        AtomicInteger remaining = new AtomicInteger(1);
        AtomicInteger accepted = new AtomicInteger(0);
        CountDownLatch bothRead = new CountDownLatch(2);
        CountDownLatch releaseWriters = new CountDownLatch(1);
        Thread[] callers = new Thread[2];

        for (int i = 0; i < callers.length; i++) {
            Object callerLock = new Object();
            callers[i] = new Thread(() -> {
                synchronized (callerLock) {
                    int observed = remaining.get();
                    bothRead.countDown();
                    try {
                        releaseWriters.await();
                    } catch (InterruptedException e) {
                        Thread.currentThread().interrupt();
                        return;
                    }
                    if (observed > 0) {
                        // Atomic set prevents a torn value, but does not make
                        // this earlier check and later decision one operation.
                        remaining.set(observed - 1);
                        accepted.incrementAndGet();
                    }
                }
            }, "caller-" + i);
        }

        for (Thread caller : callers) caller.start();
        bothRead.await();
        releaseWriters.countDown();
        for (Thread caller : callers) caller.join();
        System.out.printf("%s: accepted=%d remaining=%d%n",
                perCallerLock ? "per-caller-lock negative control" : "atomic check-then-act",
                accepted.get(), remaining.get());
        if (accepted.get() != 2 || remaining.get() != 0) {
            throw new AssertionError("forced interleaving did not reproduce the expected outcome");
        }
    }

    private static void runSharedLock() throws InterruptedException {
        AtomicInteger remaining = new AtomicInteger(1);
        AtomicInteger accepted = new AtomicInteger(0);
        Object sharedLock = new Object();
        Thread[] callers = new Thread[2];

        for (int i = 0; i < callers.length; i++) {
            callers[i] = new Thread(() -> {
                synchronized (sharedLock) {
                    if (remaining.get() > 0) {
                        remaining.decrementAndGet();
                        accepted.incrementAndGet();
                    }
                }
            }, "protected-caller-" + i);
        }
        for (Thread caller : callers) caller.start();
        for (Thread caller : callers) caller.join();

        System.out.printf("shared-lock control: accepted=%d remaining=%d%n",
                accepted.get(), remaining.get());
        if (accepted.get() != 1 || remaining.get() != 0) {
            throw new AssertionError("shared lock failed to protect the invariant");
        }
    }

    private static void runPublication() throws InterruptedException {
        AtomicReference<Snapshot> published = new AtomicReference<>();
        AtomicReference<Throwable> readerFailure = new AtomicReference<>();
        Thread reader = new Thread(() -> {
            try {
                long deadline = System.nanoTime() + 2_000_000_000L;
                Snapshot value;
                while ((value = published.get()) == null) {
                    if (System.nanoTime() > deadline) {
                        throw new AssertionError("publication deadline expired");
                    }
                    Thread.onSpinWait();
                }
                if (value.version != 8 || !"ready".equals(value.title)) {
                    throw new AssertionError("incomplete snapshot");
                }
                System.out.printf("atomic-reference publication: version=%d title=%s%n",
                        value.version, value.title);
            } catch (Throwable failure) {
                readerFailure.set(failure);
            }
        }, "snapshot-reader");

        reader.start();
        published.set(new Snapshot(8, "ready"));
        reader.join(2_500);
        if (reader.isAlive()) throw new AssertionError("reader did not finish");
        Throwable failure = readerFailure.get();
        if (failure != null) throw new AssertionError("publication reader failed", failure);
    }

    public static void main(String[] args) throws InterruptedException {
        runForcedRace(false);
        runForcedRace(true);
        runSharedLock();
        runPublication();
    }
}
