import fcntl, hashlib, os, re, subprocess, sys, tempfile
from pathlib import Path

def require(ok, message):
    if not ok:
        raise SystemExit(message)

def artifact(digest):
    require(re.fullmatch("[0-9a-f]{64}", digest), "invalid digest")
    path = Path("store") / (digest + ".pyz")
    require(hashlib.sha256(path.read_bytes()).hexdigest() == digest,
            "artifact mismatch")
    return path

op, env, *args = sys.argv[1:]
require(env in ("staging", "live"), "unknown target")
root = Path(env)
pointer = root / "current"
with (root / "lock").open("a") as lock:
    fcntl.flock(lock, fcntl.LOCK_EX)
    current = pointer.read_text().strip() if pointer.exists() else "empty"
    if op == "promote":
        expected, candidate = args
        require(current == expected, "stale approval")
        artifact(candidate)
        with tempfile.NamedTemporaryFile(mode="w", dir=root, delete=False) as f:
            f.write(candidate + "\n")
        os.replace(f.name, pointer)
        print(env, current, "->", candidate)
    elif op == "probe":
        package = artifact(current)
        with (root / "sample").open("rb") as sample:
            result = subprocess.check_output([sys.executable, str(package)],
                                             stdin=sample, text=True, timeout=5)
        print(env, current, "observed", result.strip())
        require(result.strip() == "100", "wrong report")
    else:
        raise SystemExit("use promote or probe")
