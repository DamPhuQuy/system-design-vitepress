"""Exercise a real loopback service with synthetic schedules, time, and labels."""
import argparse
import http.client
import json
import sqlite3
import tempfile
import threading
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing, contextmanager
from pathlib import Path
import service


def check(ok,message):
    if not ok:
        raise AssertionError(message)


@contextmanager
def running(path,tokens,now,drop=lambda site,slot:False):
    with service.server(path,tokens,lambda:now[0],drop) as app:
        thread=threading.Thread(target=app.serve_forever,kwargs={"poll_interval":.02})
        thread.start()
        try:
            yield app.server_port
        finally:
            app.shutdown()
            thread.join()


def request(port,tokens,site,body=None,actor=None,route="slots"):
    headers={"Authorization":"Bearer "+tokens[actor or site],"Content-Type":"application/json"}
    raw=body if isinstance(body,bytes) else json.dumps(body).encode() if body is not None else None
    with closing(http.client.HTTPConnection("127.0.0.1",port,timeout=6)) as conn:
        conn.request("POST" if raw is not None else "GET",f"/{site}/{route}",raw,headers)
        try:
            response=conn.getresponse()
        except http.client.RemoteDisconnected:
            return 0,"unknown"
        data=response.read().decode()
        return response.status, data if route=="metrics" else json.loads(data)


def backup(source,target):
    with closing(sqlite3.connect(source)) as src, closing(sqlite3.connect(target)) as dst:
        src.backup(dst)
        check(dst.execute("PRAGMA integrity_check").fetchone()==("ok",),"backup integrity")


def snapshot(path):
    with closing(sqlite3.connect(path)) as db:
        return {t:list(db.execute("SELECT * FROM "+t+" ORDER BY 1,2"))
                for t in ("schedule","policy","observation")}


def transport_trial(root):
    db=root/"transport.db"
    queue=root/"edge.db"
    service.create(db,0)
    now=[5]
    tokens=service.credentials()
    item=dict(slot=0,revision="v1",flag=1)
    with closing(sqlite3.connect(queue)) as edge,edge:
        edge.execute("CREATE TABLE pending(slot INTEGER PRIMARY KEY,payload TEXT)")
        edge.execute("INSERT INTO pending VALUES(0,?)",(json.dumps(item),))
    with running(db,tokens,now,lambda s,i:True) as port:
        check(request(port,tokens,"A",item)[0]==0,"expected ambiguous commit")
    # Both handles close. The sender has no receipt and must reopen its queue.
    now[0]=250
    with running(db,tokens,now) as port:
        with closing(sqlite3.connect(queue)) as edge,edge:
            body=json.loads(edge.execute("SELECT payload FROM pending").fetchone()[0])
            check(request(port,tokens,"A",body)==(200,"duplicate"),"retry")
            edge.execute("DELETE FROM pending WHERE slot=0")
        check(request(port,tokens,"A")[1][0]["state"]=="timely","retry moved first visibility")
        check(request(port,tokens,"B",actor="A")[0]==403,"tenant read")
        check(request(port,tokens,"B",item,actor="A")[0]==403,"tenant write")
        check(request(port,tokens,"B",actor="A",route="metrics")[0]==403,"tenant metrics")
        check(request(port,tokens,"A",b'{"flag":0,"flag":1,"revision":"v1","slot":1}')[0]==400,"ambiguous JSON")
        check(request(port,tokens,"A",dict(item,slot=3))[0]==422,"future slot")
        check(request(port,tokens,"B",dict(item,flag=0))[0]==201,"independent site")
        check(request(port,tokens,"B")[1][0]["suggestion"] is None,"late suggestion")
        barrier=threading.Barrier(2)
        def compete(flag):
            barrier.wait(timeout=3)
            return request(port,tokens,"A",dict(item,slot=1,flag=flag))[0]
        with ThreadPoolExecutor(2) as pool:
            results=list(pool.map(compete,[0,1]))
        check(sorted(results)==[201,409],"conflicting writers")
        original=request(port,tokens,"A")[1]
        check(original[1]["state"]=="late" and original[2]["state"]=="pending","state boundaries")
        restored=root/"restored.db"
        backup(db,restored)
        # Demonstrate why a valid backup can still lose a later acknowledged write.
        check(request(port,tokens,"A",dict(item,slot=2))[0]==201,"post-backup write")
    check(len(snapshot(db)["observation"])==4,"source count")
    check(len(snapshot(restored)["observation"])==3,"restore count")
    with running(restored,tokens,now) as port:
        check(request(port,tokens,"A")[1]==original,"restored read path")
        check(request(port,tokens,"A")[1][2]["state"]=="pending","missing later write")
    return dict(lost_reply="retried after reopen",race=sorted(results),
                source_rows=4,restored_rows=3,release="hold until post-backup write reconciled")


def pilot(root,mode):
    db=root/(mode+".db")
    service.create(db,0)
    tokens=service.credentials()
    now=[0]
    events=[]
    for site in "AB":
        for i in range(100):
            shifted=site=="B" and mode=="drift"
            flag=int(i%10==(1 if shifted else 0))
            due=i*120
            visible=due+10
            if mode=="link" and site=="B":
                if 30<=i<35:
                    continue
                if 10<=i<30:
                    visible=3610
            events.append((visible,site,i,flag,"v2" if shifted else "v1"))
    report={}
    with running(db,tokens,now) as port:
        for visible,site,i,flag,rev in sorted(events):
            now[0]=visible
            event=dict(slot=i,flag=flag,revision=rev)
            check(request(port,tokens,site,event)[0]==201,"first delivery")
            if i%5==0:
                check(request(port,tokens,site,event)[0]==200,"duplicate delivery")
        now[0]=12100
        for site in "AB":
            status,rows=request(port,tokens,site)
            check(status==200 and [r["slot"] for r in rows]==list(range(100)),"roster")
            counts={state:sum(r["state"]==state for r in rows) for state in ("timely","late","missing")}
            # The independent inspection log labels slots 0,10,...,90 as issues.
            true_flags=sum(r["suggestion"]==1 and r["slot"]%10==0 for r in rows)
            flags=sum(r["suggestion"]==1 for r in rows)
            status,text=request(port,tokens,site,route="metrics")
            check(status==200,"scrape")
            for state,n in counts.items():
                check(f'field_slots{{site="{site}",state="{state}"}} {n}' in text.splitlines(),"metric mismatch")
            (root/f"{mode}-{site}.prom").write_text(text)
            with closing(sqlite3.connect(db)) as c:
                direct=c.execute("""SELECT COUNT(*),COUNT(o.slot),
                    SUM(CASE WHEN o.visible<=s.due+60 THEN 1 ELSE 0 END)
                    FROM schedule s LEFT JOIN observation o USING(site,slot)
                    WHERE s.site=?""",(site,)).fetchone()
            check(direct==(100,100-counts["missing"],counts["timely"]),"independent SQL")
            hold=counts["timely"]<95 or true_flags<9
            report[site]=dict(**counts,flags=flags,correct_flags=true_flags,issues=10,
                              decision="manual fallback" if hold else "continue shadow only")
            if hold:
                with closing(sqlite3.connect(db)) as c,c:
                    c.execute("UPDATE policy SET enabled=0 WHERE site=?",(site,))
                after=request(port,tokens,site)[1]
                check(all(r["suggestion"] is None for r in after),"containment")
        check(request(port,tokens,"A")[1][0]["suggestion"]==1,"unaffected site")
    b=report["B"]
    expected={"normal":(100,0,0,10),"link":(75,20,5,7),"drift":(100,0,0,0)}
    check(tuple(b[k] for k in ("timely","late","missing","correct_flags"))==expected[mode],"pilot outcome")
    return report


def run(root):
    evidence={"scope":"Synthetic clocks and labels. Real loopback HTTP and local SQLite.",
              "transport":transport_trial(root)}
    for mode in ("normal","link","drift"):
        evidence[mode]=pilot(root,mode)
    (root/"decision.json").write_text(json.dumps(evidence,indent=2)+"\n")
    print(json.dumps(evidence,indent=2))


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--out",type=Path,help="New directory for synthetic evidence")
    args=parser.parse_args()
    if args.out:
        args.out.mkdir(mode=0o700,parents=True,exist_ok=False)
        run(args.out)
    else:
        with tempfile.TemporaryDirectory() as d:
            run(Path(d))
