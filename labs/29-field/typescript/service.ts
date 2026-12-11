/** Loopback teaching service in TypeScript with duplicate-JSON-key detection & node:sqlite. */
import { randomBytes, timingSafeEqual } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

export function createDb(dbPath: string, start: number): void {
  const db = new DatabaseSync(dbPath);
  try {
    db.exec(`
      CREATE TABLE schedule(site TEXT, slot INTEGER, due INTEGER, PRIMARY KEY(site,slot));
      CREATE TABLE observation(site TEXT, slot INTEGER, flag INTEGER NOT NULL,
          revision TEXT NOT NULL, visible INTEGER NOT NULL,
          PRIMARY KEY(site,slot), FOREIGN KEY(site,slot) REFERENCES schedule);
      CREATE TABLE policy(site TEXT PRIMARY KEY, enabled INTEGER NOT NULL);
    `);
    db.exec("BEGIN");
    const insSched = db.prepare("INSERT INTO schedule VALUES(?,?,?)");
    for (const s of ["A", "B"]) {
      for (let i = 0; i < 100; i++) insSched.run(s, i, start + i * 120);
    }
    db.exec("INSERT INTO policy VALUES('A',1),('B',1)");
    db.exec("COMMIT");
  } finally {
    db.close();
  }
}

export function parseUniqueJson(src: string): any {
  let pos = 0;
  const skipWs = () => {
    while (pos < src.length && " \t\n\r".includes(src[pos])) pos++;
  };
  const parseStr = (): string => {
    if (src[pos++] !== '"') throw new Error("expected string");
    let out = "";
    while (pos < src.length) {
      const c = src[pos++];
      if (c === '"') return out;
      if (c === "\\") {
        const e = src[pos++];
        if (e === '"' || e === "\\" || e === "/") out += e;
        else if (e === "n") out += "\n";
        else if (e === "r") out += "\r";
        else if (e === "t") out += "\t";
        else if (e === "b") out += "\b";
        else if (e === "f") out += "\f";
        else if (e === "u") {
          out += String.fromCharCode(parseInt(src.slice(pos, pos + 4), 16));
          pos += 4;
        } else throw new Error("bad escape");
      } else {
        out += c;
      }
    }
    throw new Error("unterminated string");
  };
  const parseVal = (depth: number): any => {
    if (depth > 64) throw new Error("too deep");
    skipWs();
    const c = src[pos];
    if (c === '"') return parseStr();
    if (c === "{") {
      pos++;
      const obj: Record<string, any> = {};
      skipWs();
      if (src[pos] === "}") { pos++; return obj; }
      while (true) {
        skipWs();
        const k = parseStr();
        skipWs();
        if (src[pos++] !== ":") throw new Error("expected :");
        const v = parseVal(depth + 1);
        if (Object.hasOwn(obj, k)) throw new Error("duplicate JSON field");
        obj[k] = v;
        skipWs();
        const sep = src[pos++];
        if (sep === "}") break;
        if (sep !== ",") throw new Error("expected , or }");
      }
      return obj;
    }
    if (c === "[") {
      pos++;
      const arr: any[] = [];
      skipWs();
      if (src[pos] === "]") { pos++; return arr; }
      while (true) {
        arr.push(parseVal(depth + 1));
        skipWs();
        const sep = src[pos++];
        if (sep === "]") break;
        if (sep !== ",") throw new Error("expected , or ]");
      }
      return arr;
    }
    const m = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?|^(?:true|false|null)/.exec(src.slice(pos));
    if (!m) throw new Error("invalid json");
    pos += m[0].length;
    return JSON.parse(m[0]);
  };
  skipWs();
  const val = parseVal(0);
  skipWs();
  if (pos !== src.length) throw new Error("trailing json");
  return val;
}

function accept(dbPath: string, site: string, payload: any, clock: () => number): [number, string] {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return [400, "schema"];
  const keys = Object.keys(payload).sort();
  if (JSON.stringify(keys) !== '["flag","revision","slot"]') return [400, "schema"];
  const { slot, flag, revision } = payload;
  if (
    !Number.isInteger(slot) || slot < 0 || slot >= 100 ||
    !Number.isInteger(flag) || (flag !== 0 && flag !== 1) ||
    (revision !== "v1" && revision !== "v2")
  ) {
    return [400, "schema"];
  }
  const db = new DatabaseSync(dbPath, { timeout: 3000 });
  try {
    db.exec("PRAGMA foreign_keys=ON; BEGIN IMMEDIATE");
    try {
      const due = db.prepare("SELECT due FROM schedule WHERE site=? AND slot=?").get(site, slot) as
        | { due: number }
        | undefined;
      const now = Math.trunc(clock());
      if (!due || Number(due.due) > now) {
        db.exec("ROLLBACK");
        return [422, "outside schedule"];
      }
      const prev = db
        .prepare("SELECT flag,revision FROM observation WHERE site=? AND slot=?")
        .get(site, slot) as { flag: number; revision: string } | undefined;
      if (prev) {
        db.exec("COMMIT");
        return Number(prev.flag) === flag && prev.revision === revision ? [200, "duplicate"] : [409, "conflict"];
      }
      db.prepare("INSERT INTO observation VALUES(?,?,?,?,?)").run(site, slot, flag, revision, now);
      db.exec("COMMIT");
      return [201, "recorded"];
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  } finally {
    db.close();
  }
}

export function view(dbPath: string, site: string, now: number) {
  const db = new DatabaseSync(dbPath);
  try {
    const rows = db
      .prepare(
        `SELECT s.slot,s.due,o.visible,o.flag,p.enabled FROM schedule s
         JOIN policy p ON p.site=s.site
         LEFT JOIN observation o ON o.site=s.site AND o.slot=s.slot
         WHERE s.site=? AND s.due<=? ORDER BY s.slot`,
      )
      .all(site, now) as Array<{
      slot: number;
      due: number;
      visible: number | null;
      flag: number | null;
      enabled: number;
    }>;
    return rows.map((r) => {
      const slot = Number(r.slot);
      const due = Number(r.due);
      const visible = r.visible === null ? null : Number(r.visible);
      const flag = r.flag === null ? null : Number(r.flag);
      const enabled = Number(r.enabled);
      const state =
        visible === null
          ? now <= due + 60
            ? "pending"
            : "missing"
          : visible > due + 60
            ? "late"
            : "timely";
      return {
        slot,
        due,
        state,
        suggestion: state === "timely" && enabled ? flag : null,
      };
    });
  } finally {
    db.close();
  }
}

export function metrics(dbPath: string, site: string, now: number): Buffer {
  const rows = view(dbPath, site, now).filter((r) => r.due + 60 < now);
  const lines = [
    "# HELP field_slots Scheduled slots past their deadline by receipt state.",
    "# TYPE field_slots gauge",
  ];
  for (const st of ["timely", "late", "missing"]) {
    const count = rows.filter((r) => r.state === st).length;
    lines.push(`field_slots{site="${site}",state="${st}"} ${count}`);
  }
  return Buffer.from(lines.join("\n") + "\n", "utf8");
}

function safeEqualStr(a: string, b: string): boolean {
  const ba = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

export function createServiceServer(
  dbPath: string,
  tokens: Record<string, string>,
  clock: () => number = () => Date.now() / 1000,
  dropAfterCommit: (site: string, slot: number) => boolean = () => false,
): http.Server {
  return http.createServer((req, res) => {
    const reply = (status: number, body: Buffer | unknown) => {
      const isBuf = Buffer.isBuffer(body);
      const buf = isBuf ? body : Buffer.from(JSON.stringify(body), "utf8");
      res.writeHead(status, {
        "Content-Type": isBuf ? "text/plain; version=0.0.4; charset=utf-8" : "application/json",
        "Cache-Control": "no-store",
        "Content-Length": buf.length,
      });
      res.end(buf);
    };

    const parts = (req.url ?? "").split("/");
    if (parts.length !== 3 || !Object.hasOwn(tokens, parts[1])) {
      return reply(404, "route");
    }
    const [, site, route] = parts;
    const auth = req.headers.authorization;
    if (typeof auth !== "string" || !safeEqualStr(auth, `Bearer ${tokens[site]}`)) {
      return reply(403, "denied");
    }
    if (req.method === "GET" && route === "slots") {
      return reply(200, view(dbPath, site, Math.trunc(clock())));
    }
    if (req.method === "GET" && route === "metrics") {
      return reply(200, metrics(dbPath, site, Math.trunc(clock())));
    }
    if (req.method !== "POST" || route !== "slots") {
      return reply(404, "route");
    }
    const cl = req.headers["content-length"];
    if (typeof cl !== "string" || req.headers["transfer-encoding"] || !/^\d+$/.test(cl)) {
      return reply(400, "framing");
    }
    const size = Number(cl);
    if (size < 1 || size > 1024) return reply(413, "size");
    const ct = (req.headers["content-type"] ?? "").split(";")[0].trim().toLowerCase();
    if (ct !== "application/json") return reply(415, "type");

    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      const raw = Buffer.concat(chunks);
      if (raw.length !== size) return reply(400, "incomplete");
      try {
        const obj = parseUniqueJson(raw.toString("utf8"));
        const [status, body] = accept(dbPath, site, obj, clock);
        if (status === 201 && dropAfterCommit(site, obj.slot)) {
          req.socket.destroy();
          return;
        }
        reply(status, body);
      } catch {
        reply(400, "invalid input");
      }
    });
  });
}

export function credentials(): Record<string, string> {
  return { A: randomBytes(24).toString("hex"), B: randomBytes(24).toString("hex") };
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const dir = args[0];
  if (!dir) {
    console.error("usage: node service.ts <dir> [--init] [--port N]");
    process.exit(1);
  }
  let port = 0;
  let init = false;
  for (let i = 1; i < args.length; i++) {
    if (args[i] === "--init") init = true;
    else if (args[i] === "--port") port = Number(args[++i]);
  }
  const dbPath = path.join(dir, "site.db");
  if (init) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    createDb(dbPath, Math.trunc(Date.now() / 1000));
    const toks = credentials();
    for (const [site, tok] of Object.entries(toks)) {
      fs.writeFileSync(path.join(dir, `${site}.header`), `Authorization: Bearer ${tok}\n`, { mode: 0o600 });
    }
  }
  const toks = {
    A: fs.readFileSync(path.join(dir, "A.header"), "utf8").trim().split(/\s+/).pop()!,
    B: fs.readFileSync(path.join(dir, "B.header"), "utf8").trim().split(/\s+/).pop()!,
  };
  const srv = createServiceServer(dbPath, toks);
  srv.listen(port, "127.0.0.1", () => {
    console.log(`Listening at http://127.0.0.1:${(srv.address() as any).port}`);
  });
}
