/** Show process-private state and explicit IPC using Node child_process. */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";

let processValue = 1;

if (process.argv.includes("--child")) {
  processValue = 0;
  process.send?.({ value: processValue });
  process.exit(0);
}

const child = spawn(process.execPath, [import.meta.filename, "--child"], {
  stdio: ["ignore", "inherit", "inherit", "ipc"],
});

let childValue: number | undefined;
child.on("message", (msg: { value: number }) => {
  childValue = msg.value;
});

const timer = setTimeout(() => {
  child.kill();
  throw new Error("child process timed out");
}, 5000);

child.on("exit", (code) => {
  clearTimeout(timer);
  assert.equal(code, 0, `child exited with status ${code}`);
  assert.equal(processValue, 1);
  assert.equal(childValue, 0);
  console.log(`parent private value=${processValue}; child reported value=${childValue} via IPC`);
});
