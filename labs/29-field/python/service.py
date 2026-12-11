"""Loopback teaching service. No public listener, production secrets or real records."""
import argparse
import hmac
import json
import os
import secrets
import sqlite3
import time
from contextlib import closing
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


def create(path, start):
    with closing(sqlite3.connect(path)) as db, db:
        db.executescript("""
        CREATE TABLE schedule(site TEXT, slot INTEGER, due INTEGER,
            PRIMARY KEY(site,slot));
        CREATE TABLE observation(site TEXT, slot INTEGER, flag INTEGER NOT NULL,
            revision TEXT NOT NULL, visible INTEGER NOT NULL,
            PRIMARY KEY(site,slot), FOREIGN KEY(site,slot) REFERENCES schedule);
        CREATE TABLE policy(site TEXT PRIMARY KEY, enabled INTEGER NOT NULL);
        """)
        db.executemany("INSERT INTO schedule VALUES(?,?,?)",
                       ((s,i,start+i*120) for s in ("A","B") for i in range(100)))
        db.executemany("INSERT INTO policy VALUES(?,1)", [("A",),("B",)])


def parse_unique(pairs):
    if len(dict(pairs)) != len(pairs):
        raise ValueError("duplicate JSON field")
    return dict(pairs)


def accept(path, site, payload, clock):
    if not isinstance(payload, dict) or set(payload) != {"slot","flag","revision"}:
        return 400, "schema"
    slot, flag, rev = (payload[k] for k in ("slot","flag","revision"))
    if (type(slot) is not int or not 0 <= slot < 100 or type(flag) is not int
            or flag not in (0,1) or rev not in ("v1","v2")):
        return 400, "schema"
    with closing(sqlite3.connect(path,timeout=3)) as db, db:
        db.execute("PRAGMA foreign_keys=ON")
        db.execute("BEGIN IMMEDIATE")
        due = db.execute("SELECT due FROM schedule WHERE site=? AND slot=?",
                         (site,slot)).fetchone()
        now = int(clock())
        if not due or due[0] > now:
            return 422, "outside schedule"
        previous = db.execute("SELECT flag,revision FROM observation WHERE site=? AND slot=?",
                              (site,slot)).fetchone()
        if previous:
            return (200,"duplicate") if previous == (flag,rev) else (409,"conflict")
        db.execute("INSERT INTO observation VALUES(?,?,?,?,?)",(site,slot,flag,rev,now))
        return 201, "recorded"


def view(path, site, now):
    with closing(sqlite3.connect(path)) as db:
        rows = db.execute("""
          SELECT s.slot,s.due,o.visible,o.flag,p.enabled FROM schedule s
          JOIN policy p ON p.site=s.site
          LEFT JOIN observation o ON o.site=s.site AND o.slot=s.slot
          WHERE s.site=? AND s.due<=? ORDER BY s.slot
        """,(site,now)).fetchall()
    result = []
    for slot,due,visible,flag,enabled in rows:
        state = ("pending" if now <= due+60 else "missing") if visible is None else (
            "late" if visible > due+60 else "timely")
        result.append(dict(slot=slot,due=due,state=state,
                           suggestion=flag if state=="timely" and enabled else None))
    return result


def metrics(path, site, now):
    rows = [r for r in view(path,site,now) if r["due"]+60 < now]
    lines = ["# HELP field_slots Scheduled slots past their deadline by receipt state.", "# TYPE field_slots gauge"]
    for state in ("timely","late","missing"):
        count = sum(r["state"]==state for r in rows)
        lines.append(f'field_slots{site_label(site,state)} {count}')
    return ("\n".join(lines)+"\n").encode()


def site_label(site,state):
    return '{site="'+site+'",state="'+state+'"}'


class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args):
        pass

    def reply(self,status,body):
        if isinstance(body,bytes):
            kind="text/plain; version=0.0.4; charset=utf-8"
        else:
            kind="application/json"
            body=json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type",kind)
        self.send_header("Cache-Control","no-store")
        self.send_header("Content-Length",str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def handle_request(self,write):
        self.connection.settimeout(4)
        parts=self.path.split("/")
        if len(parts)!=3 or parts[1] not in self.server.tokens:
            return self.reply(404,"route")
        _,site,route=parts
        auth=self.headers.get_all("Authorization",[])
        if len(auth)!=1 or not hmac.compare_digest(auth[0].encode(),
                ("Bearer "+self.server.tokens[site]).encode()):
            return self.reply(403,"denied")
        try:
            if not write and route=="slots":
                return self.reply(200,view(self.server.db,site,int(self.server.clock())))
            if not write and route=="metrics":
                return self.reply(200,metrics(self.server.db,site,int(self.server.clock())))
            if not write or route!="slots":
                return self.reply(404,"route")
            lengths=self.headers.get_all("Content-Length",[])
            if len(lengths)!=1 or self.headers.get("Transfer-Encoding") or not lengths[0].isdigit():
                return self.reply(400,"framing")
            size=int(lengths[0])
            if not 1<=size<=1024:
                return self.reply(413,"size")
            if self.headers.get_content_type()!="application/json":
                return self.reply(415,"type")
            raw=self.rfile.read(size)
            if len(raw)!=size:
                return self.reply(400,"incomplete")
            obj=json.loads(raw.decode("utf-8"),object_pairs_hook=parse_unique)
            status,body=accept(self.server.db,site,obj,self.server.clock)
            # Test hook is server-side only. No request header can enable it.
            if status==201 and self.server.drop_after_commit(site,obj["slot"]):
                self.close_connection=True
                return
            return self.reply(status,body)
        except (ValueError,RecursionError,TimeoutError):
            return self.reply(400,"invalid input")
        except sqlite3.Error:
            return self.reply(503,"storage unavailable")

    def do_GET(self):
        self.handle_request(False)

    def do_POST(self):
        self.handle_request(True)


def server(db,tokens,clock=time.time,drop=lambda site,slot:False,port=0):
    httpd=ThreadingHTTPServer(("127.0.0.1",port),Handler)
    httpd.daemon_threads=False
    httpd.db=db
    httpd.tokens=tokens
    httpd.clock=clock
    httpd.drop_after_commit=drop
    return httpd


def credentials():
    return {site:secrets.token_hex(24) for site in ("A","B")}


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("directory",type=Path)
    parser.add_argument("--port",type=int,default=0)
    parser.add_argument("--init",action="store_true")
    args=parser.parse_args()
    root=args.directory
    db=root/"site.db"
    if args.init:
        root.mkdir(mode=0o700,parents=True,exist_ok=False)
        create(db,int(time.time()))
        tokens=credentials()
        for site,token in tokens.items():
            path=root/(site+".header")
            with os.fdopen(os.open(path,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600),"w") as f:
                f.write("Authorization: Bearer "+token+"\n")
    if not db.is_file():
        parser.error("Initialize a new directory with --init first")
    tokens={site:(root/(site+".header")).read_text().strip().split()[-1] for site in ("A","B")}
    with server(db,tokens,port=args.port) as httpd:
        print(f"Listening at http://127.0.0.1:{httpd.server_port}",flush=True)
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__=="__main__":
    main()
