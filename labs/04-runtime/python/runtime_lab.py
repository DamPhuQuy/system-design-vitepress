"""Python counterpart to RuntimeLab.java: forced check-then-act races, shared lock, and publication."""

import threading
import time


class Snapshot:
    def __init__(self, version: int, title: str):
        self.version = version
        self.title = title


def run_forced_race(per_caller_lock: bool):
    remaining = 1
    accepted = 0
    both_read = threading.Barrier(2)
    state_lock = threading.Lock()
    threads = []

    def caller():
        nonlocal remaining, accepted
        caller_lock = threading.Lock()
        with caller_lock:
            observed = remaining
            both_read.wait(timeout=5)
            if observed > 0:
                with state_lock:
                    remaining = observed - 1
                    accepted += 1

    for i in range(2):
        threads.append(threading.Thread(target=caller, name=f"caller-{i}"))
    for t in threads:
        t.start()
    for t in threads:
        t.join(timeout=5)
    label = "per-caller-lock negative control" if per_caller_lock else "atomic check-then-act"
    print(f"{label}: accepted={accepted} remaining={remaining}")
    if accepted != 2 or remaining != 0:
        raise AssertionError("forced interleaving did not reproduce the expected outcome")


def run_shared_lock():
    remaining = 1
    accepted = 0
    shared_lock = threading.Lock()
    threads = []

    def caller():
        nonlocal remaining, accepted
        with shared_lock:
            if remaining > 0:
                remaining -= 1
                accepted += 1

    for i in range(2):
        threads.append(threading.Thread(target=caller, name=f"protected-caller-{i}"))
    for t in threads:
        t.start()
    for t in threads:
        t.join(timeout=5)
    print(f"shared-lock control: accepted={accepted} remaining={remaining}")
    if accepted != 1 or remaining != 0:
        raise AssertionError("shared lock failed to protect the invariant")


def run_publication():
    published = [None]
    pub_cond = threading.Condition()
    failure = [None]

    def reader():
        try:
            deadline = time.monotonic() + 2.0
            with pub_cond:
                while published[0] is None:
                    rem = deadline - time.monotonic()
                    if rem <= 0:
                        raise AssertionError("publication deadline expired")
                    pub_cond.wait(timeout=rem)
                value = published[0]
            if value.version != 8 or value.title != "ready":
                raise AssertionError("incomplete snapshot")
            print(f"atomic-reference publication: version={value.version} title={value.title}")
        except BaseException as exc:
            failure[0] = exc

    t = threading.Thread(target=reader, name="snapshot-reader")
    t.start()
    with pub_cond:
        published[0] = Snapshot(8, "ready")
        pub_cond.notify_all()
    t.join(timeout=2.5)
    if t.is_alive():
        raise AssertionError("reader did not finish")
    if failure[0] is not None:
        raise AssertionError("publication reader failed") from failure[0]


def main():
    run_forced_race(False)
    run_forced_race(True)
    run_shared_lock()
    run_publication()


if __name__ == "__main__":
    main()
