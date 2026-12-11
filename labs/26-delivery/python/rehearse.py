"""Exercise release decisions inside a disposable local workspace."""
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent
SHARED = HERE.parent
LIMIT = 16 * 1024  # This exercise sends only a tiny synthetic archive between jobs.


def check(ok, message):
    if not ok:
        raise RuntimeError(message)


def run(*args, reject=None):
    result = subprocess.run(args, text=True, capture_output=True, timeout=30)
    if reject is None:
        check(result.returncode == 0, f"{args} failed: {result.stderr}")
    else:
        check(result.returncode != 0 and reject in result.stderr,
              f"expected rejection {reject!r}: {result}")
        print("Observed expected rejection:", reject)
    return result.stdout.strip()


def switch(target, prior, candidate, **kwargs):
    return run(sys.executable, "release.py", "promote", target, prior, candidate, **kwargs)


def probe(target, **kwargs):
    return run(sys.executable, "release.py", "probe", target, **kwargs)


def current(target):
    return Path(target, "current").read_text().strip()


def verify_pointer(target, wanted):
    check(current(target) == wanted, f"{target} changed unexpectedly")


def build(source):
    Path("src/__main__.py").write_text(source)
    return run("bash", "ci.sh")


def package(digest):
    return Path("store", digest + ".pyz")


def ingest(record):
    check(record.get("revision") == os.environ.get("GITHUB_SHA", "local"),
          "wrong source revision")
    blob = base64.b64decode(record["payload"], validate=True)
    check(len(blob) <= LIMIT, "package exceeds exercise limit")
    digest = hashlib.sha256(blob).hexdigest()
    check(digest == record["sha256"], "transfer digest mismatch")
    package(digest).write_bytes(blob)
    return digest


def release(candidate, expect_rollback=False):
    old = current("live")
    switch("live", old, candidate)
    try:
        print(probe("live"))
    except Exception as error:
        # If someone else has changed the pointer, the rollback must stop.
        switch("live", candidate, old)
        verify_pointer("live", old)
        print("Restored:", probe("live"))
        if not expect_rollback or "wrong report" not in str(error):
            raise
        print("Detected wrong report and verified reversal.")
        return
    check(not expect_rollback, "a faulty candidate unexpectedly passed")
    verify_pointer("live", candidate)


def exercise(args):
    shutil.copy2(SHARED / "ci.sh", ".")
    shutil.copy2(HERE / "release.py", ".")
    run("bash", str(SHARED / "setup.sh"))
    source = Path("src/__main__.py").read_text()
    old = build(source)
    switch("live", "empty", old)
    print("Baseline:", probe("live"))
    if args.command == "promote":
        candidate = ingest(json.loads(args.input.read_text()))
        release(candidate)
        print("Verified promoted digest", candidate)
        return
    switch("staging", "empty", old)
    bad_source = source.replace("sum(values)", "sum(max(0, n) for n in values)")
    bad = build(bad_source)
    switch("staging", old, bad)
    print("Weak staging check:", probe("staging"))
    release(bad, expect_rollback=True)
    switch("live", bad, old, reject="stale approval")
    verify_pointer("live", old)
    with package(bad).open("ab") as out:
        out.write(b"x")
    switch("live", old, bad, reject="artifact mismatch")
    verify_pointer("live", old)
    ci = Path("ci.sh")
    ci.write_text(ci.read_text().replace("digest=$(sha256sum",
        r"check '60\n44\n-4\n' 100" + "\ndigest=$(sha256sum"))
    run("bash", "ci.sh", reject="expected 100, got 104")
    fixed = build(source + "\n# Signed cancellations are part of the report contract.\n")
    switch("staging", bad, fixed)
    print("Corrected staging:", probe("staging"))
    blob = package(fixed).read_bytes()
    check(len(blob) <= LIMIT, "package exceeds exercise limit")
    record = dict(revision=os.environ.get("GITHUB_SHA", "local"), sha256=fixed,
                  payload=base64.b64encode(blob).decode("ascii"))
    if args.command == "stage":
        with args.output.open("x") as f:
            json.dump(record, f, sort_keys=True)
        print("Staged", fixed, "from", record["revision"])
        return
    for field, value, reason in [("sha256", "0"*64, "transfer digest mismatch"),
                                  ("revision", "unexpected", "wrong source revision")]:
        try:
            ingest({**record, field: value})
        except RuntimeError as error:
            check(str(error) == reason, str(error))
        else:
            raise RuntimeError(f"accepted invalid {field}")
        verify_pointer("live", old)
    release(ingest(record))
    print("Release checks passed.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("test")
    commands.add_parser("stage").add_argument("output", type=lambda p: Path(p).absolute())
    commands.add_parser("promote").add_argument("input", type=lambda p: Path(p).absolute())
    args = parser.parse_args()
    origin = Path.cwd()
    with tempfile.TemporaryDirectory(prefix="delivery-") as tmp:
        os.chdir(tmp)
        try:
            exercise(args)
        finally:
            os.chdir(origin)


if __name__ == "__main__":
    main()
