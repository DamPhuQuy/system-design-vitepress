/** Exercise a real loopback service with synthetic schedules, time, and labels. */
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createDb, createServiceServer, credentials } from "./service.ts";

async function withServer<T>(
  dbPath: string,
  tokens: Record<string, string>,
  clock: () => number,
  drop: (site: string, slot: number) => boolean,
  fn: (port: number) => Promise<T>,
): Promise<T> {
  const srv = createServiceServer(dbPath, tokens, clock, drop);
  await new Promise<void>((resolve) => srv.listen(0, "127.0.0.1", resolve));
  const port = (srv.address() as any).port as number;
  try {
    return await fn(port);
  } finally {
    srv.closeAllConnections();
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }
}

async function httpCall(
  port: number,
  tokens: Record<string, string>,
  site: string,
  body?: unknown,
  actor?: string,
  route = "slots",
): Promise<[number, any]> {
  const raw =
    body === undefined
      ? undefined
      : Buffer.isBuffer(body)
        ? body
        : Buffer.from(JSON.stringify(body), "utf8");
  const headers: Record<string, string | number> = {
    Authorization: `Bearer ${tokens[actor ?? site]}`,
    "Content-Type": "application/json",
  };
  if (raw !== undefined) headers["Content-Length"] = raw.length;
  return new Promise((resolve) => {
    const req = http.request(
      {
        host: "127.0.0.1",
        port,
        path: `/${site}/${route}`,
        method: raw !== undefined ? "POST" : "GET",
        headers,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          resolve([res.statusCode ?? 0, route === "metrics" ? text : JSON.parse(text)]);
        });
      },
    );
    req.on("error", () => resolve([0, "unknown"]));
    if (raw !== undefined) req.write(raw);
    req.end();
  });
}

function backup(source: string, target: string): void {
  const src = new DatabaseSync(source);
  try {
    src.prepare("VACUUM INTO ?").run(target);
  } finally {
    src.close();
  }
  const dst = new DatabaseSync(target);
  try {
    const row = dst.prepare("PRAGMA integrity_check").get() as { integrity_check: string };
    assert.equal(row.integrity_check, "ok");
  } finally {
    dst.close();
  }
}

function snapshot(dbPath: string) {
  const db = new DatabaseSync(dbPath);
  try {
    return {
      schedule: db.prepare("SELECT * FROM schedule ORDER BY 1,2").all(),
      policy: db.prepare("SELECT * FROM policy ORDER BY 1").all(),
      observation: db.prepare("SELECT * FROM observation ORDER BY 1,2").all(),
    };
  } finally {
    db.close();
  }
}

async function transportTrial(root: string) {
  const dbPath = path.join(root, "transport.db");
  const queuePath = path.join(root, "edge.db");
  createDb(dbPath, 0);
  let now = 5;
  const tokens = credentials();
  const item = { slot: 0, revision: "v1", flag: 1 };
  const edge = new DatabaseSync(queuePath);
  edge.exec("CREATE TABLE pending(slot INTEGER PRIMARY KEY,payload TEXT)");
  edge.prepare("INSERT INTO pending VALUES(0,?)").run(JSON.stringify(item));
  edge.close();

  await withServer(dbPath, tokens, () => now, () => true, async (port) => {
    const [status] = await httpCall(port, tokens, "A", item);
    assert.equal(status, 0);
  });

  now = 250;
  let race: number[] = [];
  let original: any;
  const restored = path.join(root, "restored.db");
  await withServer(dbPath, tokens, () => now, () => false, async (port) => {
    const edge2 = new DatabaseSync(queuePath);
    const row = edge2.prepare("SELECT payload FROM pending").get() as { payload: string };
    const body = JSON.parse(row.payload);
    assert.deepEqual(await httpCall(port, tokens, "A", body), [200, "duplicate"]);
    edge2.exec("DELETE FROM pending WHERE slot=0");
    edge2.close();

    assert.equal((await httpCall(port, tokens, "A"))[1][0].state, "timely");
    assert.equal((await httpCall(port, tokens, "B", undefined, "A"))[0], 403);
    assert.equal((await httpCall(port, tokens, "B", item, "A"))[0], 403);
    assert.equal((await httpCall(port, tokens, "B", undefined, "A", "metrics"))[0], 403);
    assert.equal(
      (await httpCall(port, tokens, "A", Buffer.from('{"flag":0,"flag":1,"revision":"v1","slot":1}')))[0],
      400,
    );
    assert.equal((await httpCall(port, tokens, "A", { ...item, slot: 3 }))[0], 422);
    assert.equal((await httpCall(port, tokens, "B", { ...item, flag: 0 }))[0], 201);
    assert.equal((await httpCall(port, tokens, "B"))[1][0].suggestion, null);

    const results = await Promise.all([
      httpCall(port, tokens, "A", { ...item, slot: 1, flag: 0 }),
      httpCall(port, tokens, "A", { ...item, slot: 1, flag: 1 }),
    ]);
    race = results.map((r) => r[0]).sort((a, b) => a - b);
    assert.deepEqual(race, [201, 409]);
    original = (await httpCall(port, tokens, "A"))[1];
    assert.equal(original[1].state, "late");
    assert.equal(original[2].state, "pending");
    backup(dbPath, restored);
    assert.equal((await httpCall(port, tokens, "A", { ...item, slot: 2 }))[0], 201);
  });

  assert.equal(snapshot(dbPath).observation.length, 4);
  assert.equal(snapshot(restored).observation.length, 3);
  await withServer(restored, tokens, () => now, () => false, async (port) => {
    assert.deepEqual((await httpCall(port, tokens, "A"))[1], original);
    assert.equal((await httpCall(port, tokens, "A"))[1][2].state, "pending");
  });
  return {
    lost_reply: "retried after reopen",
    race,
    source_rows: 4,
    restored_rows: 3,
    release: "hold until post-backup write reconciled",
  };
}

async function pilot(root: string, mode: "normal" | "link" | "drift") {
  const dbPath = path.join(root, `${mode}.db`);
  createDb(dbPath, 0);
  const tokens = credentials();
  let now = 0;
  const events: Array<[number, string, number, number, string]> = [];
  for (const site of ["A", "B"]) {
    for (let i = 0; i < 100; i++) {
      const shifted = site === "B" && mode === "drift";
      const flag = i % 10 === (shifted ? 1 : 0) ? 1 : 0;
      const due = i * 120;
      let visible = due + 10;
      if (mode === "link" && site === "B") {
        if (i >= 30 && i < 35) continue;
        if (i >= 10 && i < 30) visible = 3610;
      }
      events.push([visible, site, i, flag, shifted ? "v2" : "v1"]);
    }
  }
  events.sort((a, b) => a[0] - b[0] || a[1].localeCompare(b[1]) || a[2] - b[2]);
  const report: Record<string, any> = {};
  await withServer(dbPath, tokens, () => now, () => false, async (port) => {
    for (const [visible, site, i, flag, rev] of events) {
      now = visible;
      const ev = { slot: i, flag, revision: rev };
      assert.equal((await httpCall(port, tokens, site, ev))[0], 201);
      if (i % 5 === 0) assert.equal((await httpCall(port, tokens, site, ev))[0], 200);
    }
    now = 12100;
    for (const site of ["A", "B"]) {
      const [status, rows] = await httpCall(port, tokens, site);
      assert.equal(status, 200);
      assert.equal(rows.length, 100);
      const counts = {
        timely: rows.filter((r: any) => r.state === "timely").length,
        late: rows.filter((r: any) => r.state === "late").length,
        missing: rows.filter((r: any) => r.state === "missing").length,
      };
      const trueFlags = rows.filter((r: any) => r.suggestion === 1 && r.slot % 10 === 0).length;
      const flags = rows.filter((r: any) => r.suggestion === 1).length;
      const [mStatus, text] = await httpCall(port, tokens, site, undefined, undefined, "metrics");
      assert.equal(mStatus, 200);
      for (const [st, n] of Object.entries(counts)) {
        assert.ok(text.split("\n").includes(`field_slots{site="${site}",state="${st}"} ${n}`));
      }
      const c = new DatabaseSync(dbPath);
      const direct = c
        .prepare(
          `SELECT COUNT(*) AS total, COUNT(o.slot) AS seen,
           SUM(CASE WHEN o.visible<=s.due+60 THEN 1 ELSE 0 END) AS timely
           FROM schedule s LEFT JOIN observation o USING(site,slot)
           WHERE s.site=?`,
        )
        .get(site) as { total: number; seen: number; timely: number };
      c.close();
      assert.equal(Number(direct.total), 100);
      assert.equal(Number(direct.seen), 100 - counts.missing);
      assert.equal(Number(direct.timely), counts.timely);
      const hold = counts.timely < 95 || trueFlags < 9;
      report[site] = {
        ...counts,
        flags,
        correct_flags: trueFlags,
        issues: 10,
        decision: hold ? "manual fallback" : "continue shadow only",
      };
      if (hold) {
        const c2 = new DatabaseSync(dbPath);
        c2.prepare("UPDATE policy SET enabled=0 WHERE site=?").run(site);
        c2.close();
        const [, after] = await httpCall(port, tokens, site);
        assert.ok(after.every((r: any) => r.suggestion === null));
      }
    }
    assert.equal((await httpCall(port, tokens, "A"))[1][0].suggestion, 1);
  });
  const b = report.B;
  const exp: Record<string, [number, number, number, number]> = {
    normal: [100, 0, 0, 10],
    link: [75, 20, 5, 7],
    drift: [100, 0, 0, 0],
  };
  assert.deepEqual([b.timely, b.late, b.missing, b.correct_flags], exp[mode]);
  return report;
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ts-field-"));
try {
  const evidence = {
    scope: "Synthetic clocks and labels. Real loopback HTTP and local SQLite.",
    transport: await transportTrial(tmp),
    normal: await pilot(tmp, "normal"),
    link: await pilot(tmp, "link"),
    drift: await pilot(tmp, "drift"),
  };
  console.log(JSON.stringify(evidence, null, 2));
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
