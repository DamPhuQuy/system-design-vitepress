"""Load a disposable historical incident and execute the six Grafana queries."""
import argparse
import datetime
import json
import socket
import subprocess
import tempfile
import time
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import ProxyHandler, build_opener
import rehearse


def samples(start, action):
    ledger, _, _ = rehearse.replay(action)
    for site in ("A", "B"):
        values = {"lab_registration_site_expected": [],
                  "lab_registration_eligible_total": [],
                  "lab_registration_bad_total": [],
                  "lab_registration_checkpoint_seconds": []}
        due = bad = 0
        checkpoint = start
        by_minute = {r[0]: r for r in ledger if r[1] == site}
        for minute in range(76):
            timestamp = start + minute * 60
            if minute and not (site == "B" and 66 <= minute <= 68):
                due, bad = by_minute[minute][-2:]
                checkpoint = timestamp
            for name, value in zip(values, (1, due, bad, checkpoint)):
                values[name].append((timestamp, value))
        for name, series in values.items():
            for timestamp, value in series:
                yield f'{name}{{site="{site}"}} {value} {timestamp}'
    yield "# EOF"


def run(root, action, keep):
    start = int(time.time()//60)*60 - 90*60
    (root/"input.om").write_text("\n".join(samples(start, action))+"\n")
    subprocess.run(["promtool","tsdb","create-blocks-from","openmetrics",
                    "input.om","data"],cwd=root,check=True)
    (root/"config.yml").write_text("scrape_configs: []\n")
    with socket.socket() as sock:
        sock.bind(("127.0.0.1",0))
        port=sock.getsockname()[1]
    addr=f"127.0.0.1:{port}"
    url="http://"+addr
    client=build_opener(ProxyHandler({}))
    with (root/"log").open("w") as log:
        proc=subprocess.Popen(["prometheus","--config.file=config.yml",
            "--storage.tsdb.path=data","--web.listen-address="+addr],cwd=root,
            stdout=log,stderr=log)
        try:
            for _ in range(150):
                if proc.poll() is not None:
                    raise RuntimeError((root/"log").read_text()[-2000:])
                try:
                    with client.open(url+"/-/ready",timeout=1) as response:
                        if response.status==200:
                            break
                except OSError:
                    pass
                time.sleep(.1)
            dashboard=json.loads((Path(__file__).resolve().parent.parent / "dashboard.json").read_text())
            for panel in dashboard["panels"]:
                query=panel["targets"][0]["expr"]
                args=urlencode(dict(query=query,start=start,end=start+75*60,step=60))
                with client.open(url+"/api/v1/query_range?"+args,timeout=5) as r:
                    series=json.load(r)["data"]["result"]
                points={s["metric"]["site"]:dict(s["values"]) for s in series}
                if set(points)!={"A","B"}:
                    raise AssertionError(panel["title"])
                at65=float(points["B"][start+65*60])
                if panel["id"] in (1,2) and not at65>14.4:
                    raise AssertionError("expected high burn")
                if "checkpoint_seconds" in query and float(points["B"][start+68*60])!=180:
                    raise AssertionError("expected stale checkpoint")
                print(panel["title"],"B at minute 65",at65)
            print("Verified dashboard queries at",url)
            print("Minute 65 UTC",datetime.datetime.fromtimestamp(start+65*60,datetime.timezone.utc))
            if keep:
                input("Press Enter to stop Prometheus and discard the local history. ")
        finally:
            if proc.poll() is None:
                proc.terminate()
                try:
                    proc.wait(timeout=6)
                except subprocess.TimeoutExpired:
                    proc.kill()
                    proc.wait()


if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--action",choices=("rollback","wait"),default="rollback")
    p.add_argument("--keep",action="store_true")
    args=p.parse_args()
    with tempfile.TemporaryDirectory() as temp:
        run(Path(temp),args.action,args.keep)
