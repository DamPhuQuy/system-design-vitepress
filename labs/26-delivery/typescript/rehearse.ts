/** Exercise release decisions inside a disposable local workspace. */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const HERE = import.meta.dirname;
const SHARED = path.resolve(HERE, "..");
const RELEASE_SCRIPT = path.join(HERE, "release.ts");
const LIMIT = 16 * 1024;

function check(ok: boolean, message: string): void {
  if (!ok) throw new Error(message);
}

function runCmd(cmd: string, args: string[], reject?: string): string {
  try {
    const out = execFileSync(cmd, args, { encoding: "utf8", timeout: 30_000, stdio: ["ignore", "pipe", "pipe"] });
    check(reject === undefined, `expected rejection ${reject}`);
    return out.trim();
  } catch (err: any) {
    const stderr = String(err.stderr ?? "");
    if (reject !== undefined) {
      check(stderr.includes(reject), `expected rejection ${JSON.stringify(reject)}: ${stderr}`);
      console.log("Observed expected rejection:", reject);
      return "";
    }
    throw new Error(`${cmd} ${args.join(" ")} failed: ${stderr || err.message}`);
  }
}

const switchPtr = (target: string, prior: string, candidate: string, reject?: string) =>
  runCmd(process.execPath, [RELEASE_SCRIPT, "promote", target, prior, candidate], reject);

const probe = (target: string, reject?: string) =>
  runCmd(process.execPath, [RELEASE_SCRIPT, "probe", target], reject);

const current = (target: string) => fs.readFileSync(path.join(target, "current"), "utf8").trim();

const verifyPointer = (target: string, wanted: string) =>
  check(current(target) === wanted, `${target} changed unexpectedly`);

const build = (source: string) => {
  fs.writeFileSync(path.join("src", "__main__.py"), source, "utf8");
  return runCmd("bash", ["ci.sh"]);
};

const pkgPath = (digest: string) => path.join("store", `${digest}.pyz`);

function ingest(record: { revision: string; payload: string; sha256: string }): string {
  check(record.revision === (process.env.GITHUB_SHA ?? "local"), "wrong source revision");
  const blob = Buffer.from(record.payload, "base64");
  check(blob.toString("base64") === record.payload.replace(/\s+/g, ""), "invalid base64");
  check(blob.length <= LIMIT, "package exceeds exercise limit");
  const digest = createHash("sha256").update(blob).digest("hex");
  check(digest === record.sha256, "transfer digest mismatch");
  fs.writeFileSync(pkgPath(digest), blob);
  return digest;
}

function release(candidate: string, expectRollback = false): void {
  const old = current("live");
  switchPtr("live", old, candidate);
  try {
    console.log(probe("live"));
  } catch (err: any) {
    switchPtr("live", candidate, old);
    verifyPointer("live", old);
    console.log("Restored:", probe("live"));
    if (!expectRollback || !String(err.message).includes("wrong report")) throw err;
    console.log("Detected wrong report and verified reversal.");
    return;
  }
  check(!expectRollback, "a faulty candidate unexpectedly passed");
  verifyPointer("live", candidate);
}

function exercise(cmd: string, targetFile?: string): void {
  fs.copyFileSync(path.join(SHARED, "ci.sh"), "ci.sh");
  runCmd("bash", [path.join(SHARED, "setup.sh")]);
  const source = fs.readFileSync(path.join("src", "__main__.py"), "utf8");
  const old = build(source);
  switchPtr("live", "empty", old);
  console.log("Baseline:", probe("live"));
  if (cmd === "promote") {
    const candidate = ingest(JSON.parse(fs.readFileSync(targetFile!, "utf8")));
    release(candidate);
    console.log("Verified promoted digest", candidate);
    return;
  }
  switchPtr("staging", "empty", old);
  const badSource = source.replace("sum(values)", "sum(max(0, n) for n in values)");
  const bad = build(badSource);
  switchPtr("staging", old, bad);
  console.log("Weak staging check:", probe("staging"));
  release(bad, true);
  switchPtr("live", bad, old, "stale approval");
  verifyPointer("live", old);
  fs.appendFileSync(pkgPath(bad), Buffer.from("x"));
  switchPtr("live", old, bad, "artifact mismatch");
  verifyPointer("live", old);

  const ci = fs.readFileSync("ci.sh", "utf8");
  fs.writeFileSync(
    "ci.sh",
    ci.replace("digest=$(sha256sum", "check '60\\n44\\n-4\\n' 100\ndigest=$(sha256sum"),
    "utf8",
  );
  runCmd("bash", ["ci.sh"], "expected 100, got 104");
  const fixed = build(source + "\n# Signed cancellations are part of the report contract.\n");
  switchPtr("staging", bad, fixed);
  console.log("Corrected staging:", probe("staging"));
  const blob = fs.readFileSync(pkgPath(fixed));
  check(blob.length <= LIMIT, "package exceeds exercise limit");
  const record = {
    revision: process.env.GITHUB_SHA ?? "local",
    sha256: fixed,
    payload: blob.toString("base64"),
  };
  if (cmd === "stage") {
    fs.writeFileSync(targetFile!, JSON.stringify(record), { flag: "wx" });
    console.log("Staged", fixed, "from", record.revision);
    return;
  }
  for (const [field, value, reason] of [
    ["sha256", "0".repeat(64), "transfer digest mismatch"],
    ["revision", "unexpected", "wrong source revision"],
  ] as const) {
    try {
      ingest({ ...record, [field]: value });
      throw new Error(`accepted invalid ${field}`);
    } catch (err: any) {
      check(err.message === reason, err.message);
    }
    verifyPointer("live", old);
  }
  release(ingest(record));
  console.log("Release checks passed.");
}

const cmd = process.argv[2];
if (!["test", "stage", "promote"].includes(cmd)) {
  console.error("usage: node rehearse.ts <test|stage|promote> [file]");
  process.exit(1);
}
const targetFile = process.argv[3] ? path.resolve(process.argv[3]) : undefined;
const origin = process.cwd();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ts-delivery-"));
try {
  process.chdir(tmp);
  exercise(cmd, targetFile);
} finally {
  process.chdir(origin);
  fs.rmSync(tmp, { recursive: true, force: true });
}
