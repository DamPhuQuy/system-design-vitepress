"""Optional live Prometheus check. Requires prometheus on PATH."""
import argparse
import json
import socket
import subprocess
import tempfile
import time
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import ProxyHandler, build_opener

import rehearse
import service

QUERY = 'sum by (site) (field_slots{state="timely"}) / sum by (site) (field_slots)'


def exercise(root, mode, keep):
    # Generate the same population used by the HTTP rehearsal, then freeze its clock.
    expected = rehearse.pilot(root, mode)
    tokens = service.credentials()
    with rehearse.running(root / (mode + ".db"), tokens, [12100]) as api:
        jobs = []
        for site, token in tokens.items():
            secret = root / (site + ".token")
            secret.write_text(token)
            secret.chmod(0o600)
            jobs.append(dict(job_name="field-" + site, metrics_path="/" + site + "/metrics",
                             authorization={"credentials_file": str(secret)},
                             static_configs=[{"targets": [f"127.0.0.1:{api}"]}]))
        config = {"global": {"scrape_interval": "1s", "scrape_timeout": "800ms"},
                  "scrape_configs": jobs}
        (root / "scrape.yml").write_text(json.dumps(config))
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        addr = f"127.0.0.1:{port}"
        url = "http://" + addr
        opener = build_opener(ProxyHandler({}))
        with (root / "prometheus.log").open("w") as log:
            proc = subprocess.Popen(["prometheus", "--config.file=scrape.yml",
                                     "--storage.tsdb.path=data",
                                     "--web.listen-address=" + addr],
                                    cwd=root, stdout=log, stderr=log)
            try:
                result = {}
                deadline = time.monotonic() + 25
                while time.monotonic() < deadline:
                    if proc.poll() is not None:
                        raise RuntimeError((root / "prometheus.log").read_text()[-2000:])
                    try:
                        query = url + "/api/v1/query?" + urlencode({"query": QUERY})
                        with opener.open(query, timeout=2) as r:
                            rows = json.load(r)["data"]["result"]
                        result = {x["metric"]["site"]: float(x["value"][1]) for x in rows}
                        if len(result) == 2:
                            break
                    except OSError:
                        pass
                    time.sleep(.25)
                target = {s: x["timely"]/100 for s,x in expected.items()}
                if result != target:
                    raise AssertionError((result, target))
                print("Verified live PromQL", result, flush=True)
                if keep:
                    print("Prometheus URL", url, flush=True)
                    print(QUERY, flush=True)
                    input("Press Enter to stop both local servers and remove temporary data. ")
            finally:
                if proc.poll() is None:
                    proc.terminate()
                    try:
                        proc.wait(timeout=6)
                    except subprocess.TimeoutExpired:
                        proc.kill()
                        proc.wait()


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("mode", choices=("normal","link","drift"))
    p.add_argument("--keep", action="store_true")
    args = p.parse_args()
    with tempfile.TemporaryDirectory() as d:
        exercise(Path(d), args.mode, args.keep)
