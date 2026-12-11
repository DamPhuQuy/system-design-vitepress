/** TypeScript/worker_threads counterpart to RuntimeLab.java using SharedArrayBuffer + Atomics. */
import assert from "node:assert/strict";
import { Worker, isMainThread, workerData } from "node:worker_threads";

// Shared Int32Array layout:
// [0]=remaining, [1]=accepted, [2]=bothReadCount, [3]=releaseFlag, [4]=sharedMutex, [5]=pubReady, [6]=pubVersion
const IDX_REMAINING = 0;
const IDX_ACCEPTED = 1;
const IDX_READ_COUNT = 2;
const IDX_RELEASE = 3;
const IDX_MUTEX = 4;
const IDX_PUB_READY = 5;
const IDX_PUB_VER = 6;

function acquireSpin(arr: Int32Array, idx: number): void {
  while (Atomics.compareExchange(arr, idx, 0, 1) !== 0) {
    Atomics.wait(arr, idx, 1, 1);
  }
}

function releaseSpin(arr: Int32Array, idx: number): void {
  Atomics.store(arr, idx, 0);
  Atomics.notify(arr, idx, 1);
}

if (!isMainThread) {
  const { sab, mode } = workerData as { sab: SharedArrayBuffer; mode: string };
  const arr = new Int32Array(sab);
  if (mode === "race") {
    // Per-caller private lock offers zero cross-thread mutual exclusion.
    const observed = Atomics.load(arr, IDX_REMAINING);
    if (Atomics.add(arr, IDX_READ_COUNT, 1) + 1 === 2) {
      Atomics.notify(arr, IDX_READ_COUNT);
    }
    while (Atomics.load(arr, IDX_RELEASE) === 0) {
      Atomics.wait(arr, IDX_RELEASE, 0, 50);
    }
    if (observed > 0) {
      Atomics.store(arr, IDX_REMAINING, observed - 1);
      Atomics.add(arr, IDX_ACCEPTED, 1);
    }
  } else if (mode === "shared_lock") {
    acquireSpin(arr, IDX_MUTEX);
    try {
      if (Atomics.load(arr, IDX_REMAINING) > 0) {
        Atomics.sub(arr, IDX_REMAINING, 1);
        Atomics.add(arr, IDX_ACCEPTED, 1);
      }
    } finally {
      releaseSpin(arr, IDX_MUTEX);
    }
  } else if (mode === "reader") {
    const deadline = Date.now() + 2000;
    while (Atomics.load(arr, IDX_PUB_READY) === 0) {
      if (Date.now() > deadline) throw new Error("publication deadline expired");
      Atomics.wait(arr, IDX_PUB_READY, 0, 10);
    }
    const ver = Atomics.load(arr, IDX_PUB_VER);
    assert.equal(ver, 8);
    console.log(`atomic-reference publication: version=${ver} title=ready`);
  }
  process.exit(0);
}

async function runWorker(sab: SharedArrayBuffer, mode: string): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const w = new Worker(import.meta.filename, { workerData: { sab, mode } });
    w.on("error", reject);
    w.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`worker exit ${code}`))));
  });
}

async function runForcedRace(perCallerLock: boolean): Promise<void> {
  const sab = new SharedArrayBuffer(7 * 4);
  const arr = new Int32Array(sab);
  Atomics.store(arr, IDX_REMAINING, 1);
  const p1 = runWorker(sab, "race");
  const p2 = runWorker(sab, "race");
  while (Atomics.load(arr, IDX_READ_COUNT) < 2) {
    Atomics.wait(arr, IDX_READ_COUNT, Atomics.load(arr, IDX_READ_COUNT), 10);
  }
  Atomics.store(arr, IDX_RELEASE, 1);
  Atomics.notify(arr, IDX_RELEASE);
  await Promise.all([p1, p2]);
  const accepted = Atomics.load(arr, IDX_ACCEPTED);
  const remaining = Atomics.load(arr, IDX_REMAINING);
  const label = perCallerLock ? "per-caller-lock negative control" : "atomic check-then-act";
  console.log(`${label}: accepted=${accepted} remaining=${remaining}`);
  assert.equal(accepted, 2);
  assert.equal(remaining, 0);
}

async function runSharedLock(): Promise<void> {
  const sab = new SharedArrayBuffer(7 * 4);
  const arr = new Int32Array(sab);
  Atomics.store(arr, IDX_REMAINING, 1);
  await Promise.all([runWorker(sab, "shared_lock"), runWorker(sab, "shared_lock")]);
  const accepted = Atomics.load(arr, IDX_ACCEPTED);
  const remaining = Atomics.load(arr, IDX_REMAINING);
  console.log(`shared-lock control: accepted=${accepted} remaining=${remaining}`);
  assert.equal(accepted, 1);
  assert.equal(remaining, 0);
}

async function runPublication(): Promise<void> {
  const sab = new SharedArrayBuffer(7 * 4);
  const arr = new Int32Array(sab);
  const reader = runWorker(sab, "reader");
  Atomics.store(arr, IDX_PUB_VER, 8);
  Atomics.store(arr, IDX_PUB_READY, 1);
  Atomics.notify(arr, IDX_PUB_READY);
  await reader;
}

await runForcedRace(false);
await runForcedRace(true);
await runSharedLock();
await runPublication();
