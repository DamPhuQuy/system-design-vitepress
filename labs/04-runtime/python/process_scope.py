"""Show process-private state and explicit IPC using Python's stdlib."""

import multiprocessing as mp

PROCESS_VALUE = 1


def child(queue):
    global PROCESS_VALUE
    PROCESS_VALUE = 0
    queue.put(PROCESS_VALUE)


def main():
    context = mp.get_context("spawn")
    queue = context.Queue()
    process = context.Process(target=child, args=(queue,))
    process.start()
    child_value = queue.get(timeout=5)
    process.join(timeout=5)

    if process.is_alive():
        process.terminate()
        process.join()
        raise RuntimeError("child process did not exit")
    if process.exitcode != 0:
        raise RuntimeError(f"child exited with status {process.exitcode}")
    if PROCESS_VALUE != 1 or child_value != 0:
        raise AssertionError("unexpected process-state result")

    print(f"parent private value={PROCESS_VALUE}; child reported value={child_value} via queue")
    queue.close()
    queue.join_thread()


if __name__ == "__main__":
    main()
