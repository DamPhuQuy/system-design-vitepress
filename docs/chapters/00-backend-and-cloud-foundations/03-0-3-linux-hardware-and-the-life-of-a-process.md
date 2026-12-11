
<a id="sec-0-3"></a>

### 0.3. Linux, hardware and the life of a process

[Part 0](#sd-0) · [Contents](#contents)

A student downloads a 5 MB exam paper. The first request takes 180 ms. The second takes 40 ms, even though you installed no application cache. Linux may have kept the file in memory. The client may have reused a connection. The runtime may have compiled a frequently executed method. To tell these explanations apart, follow the work inside one machine.

#### What the hardware does

A CPU core executes instructions. Its registers hold a small amount of immediately usable state, including the position in the instruction stream. A program might ask the CPU to load a byte, compare it with a delimiter and branch to code that parses the next field. A single request can require millions of such instructions. Two requests that both read 5 MB can have very different CPU costs if only one decompresses, parses and sorts the data.

| Resource | What it holds or does | A design consequence |
|---|---|---|
| CPU registers and hardware caches | Active values and copies of recently accessed memory | Access order can matter even when everything fits in RAM |
| Main memory (RAM) | Active code, application data, kernel structures and cached file pages | Working sets compete. Ordinary RAM loses its contents without power |
| Persistent storage, such as SSDs or hard drives | Data the storage stack has made durable | Measure operation latency, operations per second (IOPS) and bytes/s for the actual access pattern |
| Network interface | Queues and transfers packets between the host and a network | Both available bandwidth and time waiting for replies affect an operation |

A processor typically fetches memory in blocks called *cache lines*. Suppose a line holds 64 bytes and an aligned array holds 8-byte numbers. Reading eight neighbors can use one fetched line. Following eight pointers to distant objects might fetch eight lines and force each lookup to wait for the last. Hardware prefetching can help sequential scans. A cache-friendly layout can therefore improve throughput without changing an algorithm's asymptotic complexity. Line size, cache sharing and latency depend on the machine.

Storage has its own access pattern. At 10,000 completed operations/s with exactly 4 KiB of useful data each, useful throughput is

$$
10{,}000\times4096=40{,}960{,}000\ \text{B/s}\approx39.1\ \text{MiB/s}.
$$

A drive advertised at 500 MB/s for large sequential transfers may perform very differently on small random synchronous writes. Ask about request size, read/write mix, outstanding operations, flush policy and tail latency. A rotating disk pays for head movement. Flash avoids that movement but still has controller queues, internal copying and erase work. A cloud volume may also face network and service quotas.

When a device transfers a block into RAM, it can use direct memory access (DMA). The CPU arranges the operation and processes completion, often through interrupts or polling. It can run another task during the transfer. A core waiting for a memory load inside a running instruction stream behaves differently from an application thread asleep in the kernel waiting for disk. Both can make a request slow. The second usually leaves CPU time available to other threads.

#### From a shell command to a running service

A **program** is executable code. A **process** is a running instance with an address space, credentials, open handles and at least one thread of execution. Start the same server twice and you have two process IDs (PIDs), separate ordinary heaps and possibly a conflict over the listening port.

On Linux a shell often starts an external command by creating a child with an operation such as [fork](https://man7.org/linux/man-pages/man2/fork.2.html), then using [execve](https://man7.org/linux/man-pages/man2/execve.2.html) to replace the child's program image. The PID survives a successful exec. The shell can also use other launch mechanisms and can run built-ins itself. After fork, Linux can share memory pages until either process writes to them (*copy-on-write*). A large process that forks and then modifies many pages can temporarily consume much more RAM.

Application code normally runs in *user mode*. The kernel manages scheduling, memory protection, devices and shared resources. A **system call** transfers control to the kernel for operations such as opening a file or reading a socket. A library function may make several system calls or serve data from its own buffer without making any. Entering the kernel does not inherently switch to another thread.

The [scheduler](https://man7.org/linux/man-pages/man7/sched.7.html) chooses runnable threads for available logical CPUs. While running, a thread uses a CPU. While runnable but waiting its turn, it adds scheduling delay. A blocked thread waits for an event such as a readable socket or an available lock. Switching threads requires saving and restoring execution state and may disturb caches. Two hardware threads on one physical core can share execution resources. Count the capacity measured for your workload before treating each logical CPU as a full independent core.

If a handler uses 6 ms of CPU and waits 44 ms for a database reply, one isolated call takes about 50 ms. At 100 calls/s, the handler needs roughly 0.6 CPU-seconds each second. One serial worker would still complete only about 20 calls/s because it waits before starting the next one. Measure **elapsed time** with a monotonic clock and **CPU time** as time executing in user and kernel mode on behalf of the process. In a multithreaded process, CPU time summed across cores can exceed elapsed time.

When a child exits, the kernel closes its remaining descriptors and retains exit information until a parent or designated reaper collects it through a call such as [wait](https://man7.org/linux/man-pages/man2/wait.2.html). A zombie is an exited process awaiting that collection. Sending it another termination signal cannot make its parent collect the status.

#### Virtual memory and the cost of a page fault

A pointer names an address in a process's virtual address space. Page tables map virtual pages to physical frames with permissions such as readable, writable or executable. Hardware caches recent translations in a translation lookaside buffer (TLB). Two processes can use the same numeric address for unrelated data. They can also deliberately map the same underlying page.

A process typically maps code, shared libraries, a heap for dynamic allocations, thread stacks for active calls and sometimes files. Reserving a large range of virtual addresses need not allocate that much resident RAM. On access, a missing mapping or a protection condition can trigger a *page fault*. The kernel may allocate a zeroed page, map an already resident file page, copy a shared page on write or fetch data from storage. An invalid access can terminate the process.

A minor fault needs no storage I/O to resolve. A major fault requires I/O. Fault counts alone do not prove a leak. For example, touching a new 256 MiB allocation once per 4 KiB page reaches 65,536 pages. With lazy allocation, resident use and minor faults can rise as you write. Huge pages, allocator behavior and memory pressure change the counts. See the [Linux memory overview](https://docs.kernel.org/admin-guide/mm/concepts.html).

| Observation | Interpretation |
|---|---|
| Large virtual size (VSZ) | Includes reservations and mappings. Inspect residency before raising the limit |
| Resident set size (RSS) | Pages currently resident for that process, including shared pages. Summing across processes can count a page repeatedly |
| Proportional set size (PSS) | Divides shared page cost among mappings. Useful for attribution when available in `smaps_rollup` |
| Low free RAM with substantial available RAM | Linux can reclaim some caches. Check pressure, reclaim rates and latency |
| Rising major faults and swap traffic during repeat work | The active set may no longer fit. Check workload changes and file reads before diagnosing thrashing |

Under pressure Linux can reclaim clean file pages, write dirty pages back or move eligible pages to swap if configured. Repeatedly evicting data that will soon be needed can cause severe stalls. If the kernel cannot satisfy allocations under applicable limits, the out-of-memory mechanism may kill a process. A container can hit its memory limit while the host has free memory.

Use the [proc filesystem reference](https://docs.kernel.org/filesystems/proc.html) and [cgroup v2 documentation](https://docs.kernel.org/admin-guide/cgroup-v2.html) to identify the relevant scope. A cgroup accounts for and can limit a set of processes. Locate the service's actual group via `/proc/PID/cgroup` and its visible mounts. On v2, inspect `memory.current`, `memory.max`, changes in `memory.events`, `cpu.max` and `cpu.stat`. Include ancestor limits. For instance, `cpu.max` of `100000 100000` permits 100,000 microseconds of CPU time per 100,000 microsecond period, roughly one CPU on average. Multiple runnable threads can spend that budget early and then be throttled. Compare throttling deltas with slow intervals.

#### File descriptors, names and permissions

An [open](https://man7.org/linux/man-pages/man2/open.2.html) call returns a small nonnegative integer, a *file descriptor* (FD), in the calling process. The kernel entry it references holds state such as the current offset for a regular file. Duplicated or inherited descriptors may share that state. Independently opening the same path usually creates independent offsets. The integer can be reused after close. An FD alone is a poor long-lived request identifier.

By convention, 0, 1 and 2 are standard input, output and error. In Bash, `command >out.log 2>err.log` redirects the two output streams. Use new paths because `>` truncates existing files. In `producer | consumer`, a [pipe](https://man7.org/linux/man-pages/man7/pipe.7.html) carries bytes from one process to the next. A full pipe can block a writer. A reader sees end of stream once buffered bytes drain and all write ends close. One leaked write descriptor can keep the reader waiting forever.

Sockets also consume descriptors. With a soft limit of 1,024, 100 descriptors already in use and two additional sockets per proxied session, a simple upper estimate is $\lfloor(1024-100)/2\rfloor=462$ sessions. Reserve room for files, monitoring and transient connections. Connection reuse changes the count. Check the process's actual [resource limits](https://man7.org/linux/man-pages/man2/getrlimit.2.html). Raising a limit while leaking sockets merely delays failure.

A directory maps names to filesystem objects. On a typical Linux filesystem an [inode](https://man7.org/linux/man-pages/man7/inode.7.html) holds metadata and references file data. Several hard links can name the same inode. A symbolic link points to a path. Removing the last name with [unlink](https://man7.org/linux/man-pages/man2/unlink.2.html) can leave the file accessible through existing open handles. A service writing an old, unlinked log can consume disk space invisible to a normal directory walk.

For ordinary Unix permissions, read the owner, group and other triplets in `ls -l`. File mode `640` gives the owner read and write, the group read, and everyone else neither. The digits add read (4), write (2) and execute (1). On directories, read permits listing names, execute permits traversal and write together with traversal generally permits changing entries, subject to restrictions such as the sticky bit. A readable file can still be inaccessible if a parent directory denies traversal. Deletion generally depends on the parent directory's permissions.

Under ordinary mode rules without a default access control list, a [umask](https://man7.org/linux/man-pages/man2/umask.2.html) clears requested permission bits. Requesting `666` with mask `027` yields `640`. Inspect the actual service identity, groups, each path component, ACLs, mount options and any mandatory access controls when debugging. Grant only the missing permission. See [Linux path resolution](https://man7.org/linux/man-pages/man7/path_resolution.7.html).

#### Lab. Inspect a running process and stop it

Use Bash on Linux with Python 3, procps and access to your own entries in `/proc`. Run the block in a fresh shell. It creates a private temporary directory, starts a child and signals only that child. Predict whether it can read the file after deleting its name.

```bash
(
  set -eu
  d=$(mktemp -d)
  printf 'Lab directory %s\n' "$d"
  cd "$d"
  umask 027
  python3 -u - >result 2>errors <<'PY' &
import os
import signal
import time

stopping = False

def request_stop(signum, frame):
    global stopping
    stopping = True

signal.signal(signal.SIGTERM, request_stop)
with open("paper", "w+") as f:
    f.write("version 7")
    f.flush()
    f.seek(0)
    os.unlink("paper")
    print("ready", os.getpid(), f.fileno())
    deadline = time.monotonic() + 30
    while not stopping and time.monotonic() < deadline:
        time.sleep(0.05)
    print("read", f.read(), "stop requested", stopping)
PY
  pid=$!
  for i in {1..100}
  do
    if grep -q '^ready ' result
    then
      break
    fi
    sleep 0.05
  done
  grep '^ready ' result
  id
  ls -l result
  ps -p "$pid" -o pid,ppid,stat,nlwp,rss,vsz,comm
  ls -l "/proc/$pid/fd"
  grep 'Max open files' "/proc/$pid/limits"
  kill -TERM "$pid"
  wait "$pid"
  cat result errors
)
```

Look for `paper (deleted)` in the descriptor listing and `read version 7 stop requested True` in the result. The exact PID, descriptor number, limits and memory figures vary. If readiness fails, inspect the errors file in the printed directory. Remove the temporary files after inspection. On restricted systems, procfs inspection may be unavailable. The child also has a 30-second fallback exit.

[Signals](https://man7.org/linux/man-pages/man7/signal.7.html) notify processes of events. A service can handle `SIGTERM` by stopping admission, draining work to a deadline, closing resources and exiting. A supervisor may escalate to `SIGKILL`, which cannot be caught. Recovery after abrupt death must work without cleanup handlers. Some programs reload on `SIGHUP`. Check the program's contract before using it.

Useful follow-up commands include `vmstat 1 5` for host activity, `df -h` for filesystem space, `df -i` for inode exhaustion and `du -sh PATH` for a directory estimate. In ordinary `vmstat` output, the first activity row summarizes time since boot, so inspect subsequent intervals. If disk usage disagrees, investigate deleted open files, snapshots, mounts and permissions. On a test process that you control, a short `strace -tt -T -e trace=openat,read,write,fsync COMMAND` can show system call timing. Tracing can expose payloads and alter timing. Use synthetic input and keep the scope narrow.

#### When is a file durable?

A buffered library write may initially touch only process memory. Flushing the library passes data to the operating system. A successful ordinary [write](https://man7.org/linux/man-pages/man2/write.2.html) often leaves dirty pages in the kernel's page cache. A second read can see those bytes before storage persists them. A direct system call can also return a short count. Check counts and errors. With buffered APIs, handle errors from flush and close too.

For a small manifest on a local Linux filesystem supporting directory synchronization, write a new file in the target directory, flush it, call [fsync](https://man7.org/linux/man-pages/man2/fsync.2.html) on it, replace the name with an atomic same-filesystem [rename](https://man7.org/linux/man-pages/man2/rename.2.html), then sync the directory. The rename makes the new complete file visible to subsequent opens. Existing readers may finish using the old inode. Syncing the directory addresses durability of the name change. These guarantees depend on the filesystem and storage device honoring flushes.

```python
if not __debug__:
    raise RuntimeError("Run this exercise without -O or PYTHONOPTIMIZE so its assertions execute")

import os
import tempfile
from pathlib import Path

with tempfile.TemporaryDirectory() as directory:
    root = Path(directory)
    target = root / "manifest"
    target.write_text("v1", encoding="utf-8")
    with target.open(encoding="utf-8") as old:
        with tempfile.NamedTemporaryFile(
            dir=root, mode="w", encoding="utf-8", delete=False
        ) as new:
            new.write("v2")
            new.flush()
            os.fsync(new.fileno())
        os.replace(new.name, target)
        fd = os.open(root, os.O_RDONLY | os.O_DIRECTORY)
        try:
            os.fsync(fd)
        finally:
            os.close(fd)
        assert old.read() == "v1"
        assert target.read_text(encoding="utf-8") == "v2"
        print("old reader v1, fresh open v2")
```

This tests visibility through two handles. A power-loss claim requires crash testing on the intended storage stack. Production code also needs explicit permissions for the replacement, cleanup after failure and coordination between competing writers. If directory sync fails after rename, readers may already see the change. Reconcile the result before retrying. Several files that must change together need a higher-level protocol, such as publishing a single manifest or using a database transaction.
