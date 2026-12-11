
<a id="sec-26-3"></a>

### 26.3. Lab. Catch a bad reporting release and undo it

**Companion route.** Run `python3 26-delivery/rehearse.py test` to exercise the bad release, rollback, new regression check, stale approval, tampered bytes and corrected promotion. For an explicit handoff between stages, use the separate stage and promote commands in the README. Review the candidate source as well as its hash. Promotion executes trusted package bytes.

The archive also contains `.github/workflows/practice.yml`. In a repository rooted at the extracted directory it runs the local suite on pull requests and main pushes. Optional manual promotion uses the practice environment on a temporary runner. Configure reviewers and permitted branches before enabling it. The YAML alone cannot enforce those repository settings. The smaller workflow below serves a separate exercise. Keep generated evidence and credentials out of Git.

**Manual route.** Build the process one step at a time.

A daily job receives signed changes in enrollment. A positive integer adds students and a negative integer records cancellations. The report must equal the signed sum. Use invented inputs in a fresh directory. The directories named staging and live both stay on your laptop. No command contacts a production target.

#### Build the first candidate

Create the source and two cohorts. The live cohort deliberately includes cancellations. The ordinary staging cohort has none.

```bash
mkdir -p src store staging live .github/workflows
cat > src/__main__.py <<'PY'
import sys
values = [int(line) for line in sys.stdin]
print(sum(values))
PY
printf '60\n40\n' > staging/sample
printf '60\n44\n-4\n' > live/sample
```

Save the following as `ci.sh`. Run it from the project directory. It builds a zip application, executes it, checks known results and names the bytes by SHA-256. The shell exits on a failed check. Diagnostics go to standard error so the caller can capture the digest alone.

```bash
#!/usr/bin/env bash
set -euo pipefail
mkdir -p store
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
python3 -m zipapp src -o "$tmp/job.pyz"
check() {
    local result
    result=$(printf '%b' "$1" | python3 "$tmp/job.pyz")
    if [[ $result != "$2" ]]; then
        printf 'expected %s, got %s\n' "$2" "$result" >&2
        exit 1
    fi
}
check '60\n40\n' 100
check '' 0
if printf 'oops\n' | python3 "$tmp/job.pyz" 2>/dev/null; then
    echo 'accepted malformed input' >&2
    exit 1
fi
digest=$(sha256sum "$tmp/job.pyz" | cut -d' ' -f1)
cp "$tmp/job.pyz" "store/$digest.pyz"
printf '%s\n' "$digest"
```

For a GitHub repository, the following optional workflow runs the same checks on pull requests and pushes to `main`. Save it as `.github/workflows/check.yml`. Commit the source, script and workflow. Exclude generated packages, local environments and release records from source control. The example deliberately has no publication credentials. Its temporary runner discards the local package after the job.

```yaml
name: check-report
on:
  pull_request:
  push:
    branches: [main]
permissions:
  contents: read
jobs:
  check:
    runs-on: ubuntu-24.04
    timeout-minutes: 5
    steps:
      - uses: actions/checkout@de0fac2e4500dabe0009e67214ff5f5447ce83dd
        with:
          persist-credentials: false
      - run: python3 --version && bash ci.sh
```

Review and update the [pinned action](https://github.com/actions/checkout/commit/de0fac2e4500dabe0009e67214ff5f5447ce83dd) like any dependency. The hosted runner image can change. If runtime identity affects your result, pin the toolchain separately and record what actually ran. Configure the check as required for the protected branch if it must block merges. Merely creating the workflow does not enforce that policy.

#### Promote a digest under a deployment lock

Save this as `release.py`. In this model a scheduler would read `current` once per batch. The probe below plays that role on demand. A deployment changes that pointer. The expected previous digest prevents an old approval from overwriting a newer release when all writers follow this protocol.

```python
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
```

Run the sequence in one Bash session. Predict which check fails. The second revision accidentally counts cancellations as zero. The release script changes the pointer before probing, so a failed probe leaves that environment on the new version until reversal. No real customers consume this test output.

```bash
set -euo pipefail
old=$(bash ci.sh)
python3 release.py promote staging empty "$old"
python3 release.py probe staging
python3 release.py promote live empty "$old"
python3 release.py probe live

sed -i 's/sum(values)/sum(max(0, n) for n in values)/' src/__main__.py
bad=$(bash ci.sh)
python3 release.py promote staging "$old" "$bad"
python3 release.py probe staging
python3 release.py promote live "$old" "$bad"
if python3 release.py probe live; then
    echo 'unexpected success, inspect the fixture' >&2
    exit 1
else
    python3 release.py promote live "$bad" "$old"
    python3 release.py probe live
fi
```

The staging probe returns 100 for both revisions. The live probe returns 104 for the candidate and 100 after reversal. Preserve the failed result and both digests. A nonzero probe could also indicate missing data, a timeout or a broken observer. In this isolated lab any failure reverses a read-only job. For a stateful service decide which failures demand immediate containment, which justify holding traffic and which make reversal unsafe.

#### Make the regression fail before deployment

Before repairing the code, try these faults.

- Submit an approval expecting `$bad` in live immediately after reversal. Expect `stale approval` and an unchanged pointer.
- In the disposable store, append a byte to the retired bad artifact. Try promoting its original digest against the correct current pointer. Expect `artifact mismatch` before any switch. Retain a clean copy if you need it later.
- Imagine the first incorrect report was emailed. List affected batches and recipients, preserve the original report identifiers, send a versioned correction through the authorized process and verify receipt. A pointer switch changes only future executions.

Add `check '60\n44\n-4\n' 100` before the digest calculation in `ci.sh`. Run the bad revision and confirm a nonzero exit. Restore signed addition, rebuild, repeat both promotions against the actual current digests and save the results. An unchanged source can yield a different archive digest.

The operating system replaces a directory entry atomically on this local filesystem. This lab assumes cooperative local writers, trusted immutable inputs during verification and execution, and no power failure. It lacks durable deployment history, authentication, atomicity across hosts and isolation from a malicious writer changing a file after verification. The lab serializes its probe under the lock. In production, a batch already running may finish on the previous revision. Record the actual digest per output. See [Python zip applications](https://docs.python.org/3/library/zipapp.html) and [file replacement](https://docs.python.org/3/library/os.html#os.replace).
