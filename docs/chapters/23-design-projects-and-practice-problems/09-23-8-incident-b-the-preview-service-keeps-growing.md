
<a id="sec-23-8"></a>

### 23.8. Incident B. The preview service keeps growing

A Java service renders document previews. After a rollout, instances use more memory with each batch. The team proposes doubling the heap. Another engineer wants to restart every hour. You have one isolated replica, a fixed request corpus and a narrow window to decide whether to roll back.

#### First pass. Diagnose without the source

These are measurements from the local reproduction below. Each batch attempted 64 previews, including 16 cancellations. Measurements were taken between batches. The Java heap column is a point sample, taken without forcing collection.

| Checkpoint | Process RSS, KiB | Java heap used, bytes | Direct buffer estimate, bytes | HotSpot NMT total committed, KiB |
|---|---:|---:|---:|---:|
| Warm | 57,908 | 6,342,896 | 32,767 | 118,927 |
| Batch 1 complete | 75,376 | 7,391,472 | 32,767 | 122,006 |
| Batch 2 complete | 91,804 | 7,391,472 | 32,767 | 119,428 |

Stop here. Write three explanations consistent with at least two columns. For each, name a measurement that would weaken it. Explain how committed memory can exceed RSS. Estimate growth per attempted preview and predict what happens if you halve cancellations while keeping attempts fixed. State what these three samples cannot prove.

Now suppose a production replica has 180 MiB of headroom and its **cgroup charge** has grown at 3 MiB/min over the last ten minutes. Estimate the time available if that slope continues. Decide what to capture before draining the replica. Give a reason to act sooner than your estimate.

#### Build an evidence trail

Match measurements to the same process lifetime, workload and interval. A process restart resets many counters. Record the build, runtime flags, cancellation rate, active requests, worker count and cgroup membership at every checkpoint.

| Question | Instrument | What to inspect |
|---|---|---|
| Who is near a limit? | On cgroup v2, resolve the process path from `/proc/PID/cgroup` and the mounted hierarchy. Inspect `memory.current`, `memory.max`, `memory.stat` and changes in `memory.events` there and at limiting ancestors | Anonymous pages, file cache, kernel charges, siblings sharing a parent limit and kill events. An exit code alone cannot identify an OOM kill |
| Is this process accumulating resident pages? | `/proc/PID/smaps_rollup`, then selected mappings in `smaps` | RSS counts resident pages. PSS apportions shared pages. Compare anonymous and file-backed growth. A touched mapped file can raise RSS |
| Is Java retaining objects? | GC logs, comparable post-collection live sizes, allocation and retention profiles | A busy allocation path can create short-lived objects. A growing live set needs an ownership explanation |
| Is HotSpot expanding? | Native Memory Tracking (NMT) baseline and differences, live thread and loaded-class counts | Inspect thread, class, code, GC and heap categories. A large reserved stack range may have few resident pages |
| Who owns memory outside the heap? | Buffer pool MBeans, library pool metrics, outstanding native allocations and release counts | A small Java wrapper can keep a large native buffer alive. The direct buffer estimate covers one pool and may be unavailable |
| Does memory plateau after work stops? | Repeat fixed batches, allow idle time, record both outstanding bytes and RSS | Freed storage can remain in an allocator arena. A bounded reusable pool may keep its high-water mark |

Virtual reservation describes address ranges. Commitment describes memory the runtime has made available under its accounting rules. Residency describes pages currently in RAM. The sets overlap. Subtracting NMT committed bytes from RSS cannot isolate a leak. NMT tracks HotSpot categories and can miss third-party allocations, including ordinary native library calls to `malloc`.

On an authorized HotSpot replica with NMT enabled at startup, take a baseline after warm-up. Keep it fixed through comparable batches.

```sh
jcmd "$pid" VM.native_memory baseline
# Run one controlled interval.
jcmd "$pid" VM.native_memory summary.diff scale=KB
jcmd "$pid" GC.heap_info
```

Attach requires access to the target and compatible tooling. NMT has overhead. Enabling it on a new replica changes the experiment. If the incident instance lacks NMT, capture OS and existing application evidence before replacement. Avoid collecting unrestricted dumps containing user data. When the evidence points to an external allocator, reproduce with native debug symbols and an allocation profiler on an isolated build. Group **outstanding bytes by allocation stack** after an idle interval. Follow ownership through success, cancellation and error returns. A frequently called allocator may also free everything it allocates.

See [HotSpot NMT coverage](https://docs.oracle.com/en/java/javase/21/vm/native-memory-tracking.html), [jcmd](https://docs.oracle.com/en/java/javase/21/docs/specs/man/jcmd.html), [BufferPoolMXBean](https://docs.oracle.com/en/java/javase/21/docs/api/java.management/java/lang/management/BufferPoolMXBean.html), [Linux process memory accounting](https://docs.kernel.org/filesystems/proc.html) and [cgroup v2 memory controls](https://docs.kernel.org/admin-guide/cgroup-v2.html).

#### Second pass. Reproduce the failure

Commit your diagnosis and a test plan before reading the implementation. With a partner, have them build the fixture and share only the measurements. Working alone, cover the C listing until you have predicted both variants.

Use an isolated Linux directory, HotSpot JDK 21 with headers, a C compiler and room for the JVM plus native allocations. This single-threaded fixture calls a native renderer through the Java Native Interface (JNI). It simulates page use and cancellation, and caps intentionally lost allocations at 32 MiB per process. The OS reclaims them at exit. Keep the batch bounds. The diagnostic MBean invokes NMT inside the process so the lab can run even when external attach is unavailable.

Save as `Preview.java`.

```java
import java.lang.management.*;
import java.io.*;
import javax.management.ObjectName;

public class Preview {
    static { System.loadLibrary("preview"); }
    static native long render(boolean cancelled, boolean patched);
    static void sample(long outstanding) {
        var heap = ManagementFactory.getMemoryMXBean().getHeapMemoryUsage();
        long direct = ManagementFactory.getPlatformMXBeans(BufferPoolMXBean.class)
            .stream().filter(p -> p.getName().equals("direct"))
            .mapToLong(BufferPoolMXBean::getMemoryUsed).sum();
        System.out.printf("pid=%d heapUsed=%d direct=%d outstanding=%d%n",
            ProcessHandle.current().pid(), heap.getUsed(), direct, outstanding);
    }
    public static void main(String[] args) throws IOException {
        boolean patched = args[0].equals("B");
        var input = new BufferedReader(new InputStreamReader(System.in));
        for (int i = 0; i < 16; i++) render(false, patched);
        Probe.inspect("baseline"); Probe.inspect("summary.diff"); sample(0);
        for (int batch = 1; batch <= 2; batch++) {
            System.out.println("Enter to run another batch");
            if (input.readLine() == null) return;
            long balance = 0;
            for (int i = 0; i < 64; i++) {
                balance = render(i % 4 == 0, patched);
                if (balance < 0) throw new OutOfMemoryError("native allocation");
            }
            Probe.inspect("summary.diff"); sample(balance);
        }
        System.out.println("Enter to exit");
        input.readLine();
    }
}

class Probe {
    static void inspect(String action) {
        try {
            String out = (String) ManagementFactory.getPlatformMBeanServer().invoke(
                new ObjectName("com.sun.management:type=DiagnosticCommand"),
                "vmNativeMemory", new Object[]{new String[]{action, "scale=KB"}},
                new String[]{String[].class.getName()});
            System.err.println(out.lines().filter(l -> l.contains("Total:")).findFirst().orElse(out));
        } catch (Exception e) { throw new RuntimeException(e); }
    }
}
```

Save as `preview.c`. The generated header specifies the Java-to-C calling convention. The volatile stores touch the allocation so its pages can become resident.

```c
#include "Preview.h"
#include <stdlib.h>
#include <string.h>

JNIEXPORT jlong JNICALL Java_Preview_render
  (JNIEnv *env, jclass cls, jboolean cancelled, jboolean patched) {
    static jlong live = 0;
    const size_t bytes = 1024 * 1024;
    unsigned char *p = malloc(bytes);
    if (!p) return -1;
    live += bytes;
    for (size_t i = 0; i < bytes; i += 4096)
        ((volatile unsigned char *)p)[i] = 1;
    if (cancelled && !patched) return live;
    free(p);
    live -= bytes;
    return live;
}
```

Set `JAVA_HOME` to that JDK. Run A, record the warm and two post-batch samples, exit, then repeat with B in a fresh process.

```sh
"$JAVA_HOME/bin/javac" -h . Preview.java
cc -O0 -fPIC -shared -I"$JAVA_HOME/include" -I"$JAVA_HOME/include/linux" \
  preview.c -o libpreview.so
for variant in A B; do
  "$JAVA_HOME/bin/java" -Xms32m -Xmx64m -XX:NativeMemoryTracking=summary \
    -Djava.library.path=. Preview "$variant"
done
```

At each prompt, use a second terminal with the printed PID. Stop sampling a PID once that process exits.

```sh
grep -E '^(Rss|Pss|Pss_Anon|Pss_File|Private_Dirty):' "/proc/$pid/smaps_rollup"
grep '^Threads:' "/proc/$pid/status"
```

Report the change per batch for each metric. Explain which observation identifies ownership and which merely correlates with memory growth. Change the cancellation condition from every fourth operation to every eighth. Predict the revised outstanding bytes before rebuilding. Test an all-success run as a negative control.

**Transfer problem.** A second service shows flat live heap, flat direct buffers and flat outstanding bytes at the instrumented allocation site. Its process RSS plateaus after the first batch. Container memory keeps rising as previews read new files. Would you ship the same fix? Give two tests, a mitigation decision and one result that would reverse it.

[Review incident B after your investigation](#answer-b)
