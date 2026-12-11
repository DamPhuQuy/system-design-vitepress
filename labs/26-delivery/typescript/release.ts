/** Release promotion and probe tool with exclusive lock, SHA-256 verification, and atomic swap. */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

class ExitError extends Error {}

function requireCond(ok: boolean, message: string): void {
  if (!ok) throw new ExitError(message);
}

function artifact(digest: string): string {
  requireCond(/^[0-9a-f]{64}$/.test(digest), "invalid digest");
  const p = path.join("store", `${digest}.pyz`);
  requireCond(fs.existsSync(p), "artifact mismatch");
  const actual = createHash("sha256").update(fs.readFileSync(p)).digest("hex");
  requireCond(actual === digest, "artifact mismatch");
  return p;
}

function withFileLock<T>(lockPath: string, fn: () => T): T {
  const deadline = Date.now() + 5000;
  let fd: number | null = null;
  while (fd === null) {
    try {
      fd = fs.openSync(lockPath, "wx", 0o600);
    } catch (err: any) {
      if (err.code !== "EEXIST" || Date.now() > deadline) throw err;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10);
    }
  }
  try {
    return fn();
  } finally {
    fs.closeSync(fd);
    fs.rmSync(lockPath, { force: true });
  }
}

const [op, env, ...rest] = process.argv.slice(2);
requireCond(env === "staging" || env === "live", "unknown target");
const pointer = path.join(env, "current");
const lockPath = path.join(env, "lock.acquire");

try {
  withFileLock(lockPath, () => {
    const current = fs.existsSync(pointer) ? fs.readFileSync(pointer, "utf8").trim() : "empty";
    if (op === "promote") {
      const [expected, candidate] = rest;
      requireCond(current === expected, "stale approval");
      artifact(candidate);
      const tmp = path.join(env, `.current.tmp.${process.pid}`);
      fs.writeFileSync(tmp, candidate + "\n", "utf8");
      fs.renameSync(tmp, pointer);
      console.log(env, current, "->", candidate);
    } else if (op === "probe") {
      const pkg = artifact(current);
      const sample = fs.readFileSync(path.join(env, "sample"));
      const result = execFileSync("python3", [pkg], { input: sample, encoding: "utf8", timeout: 5000 }).trim();
      console.log(env, current, "observed", result);
      requireCond(result === "100", "wrong report");
    } else {
      throw new ExitError("use promote or probe");
    }
  });
} catch (err: any) {
  console.error(err.message || String(err));
  process.exit(1);
}
