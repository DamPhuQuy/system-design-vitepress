import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { readFile, writeFile, mkdir, rename, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { extname, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import MarkdownIt from "markdown-it";
import { chromium } from "playwright-core";

const projectRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));
const docsRoot = resolve(projectRoot, "docs");
const publicRoot = resolve(docsRoot, "public");
const diagramsRoot = resolve(publicRoot, "diagrams");
const temporaryRoot = resolve(publicRoot, `.diagrams-${process.pid}`);
const manifestPath = resolve(docsRoot, ".vitepress", "diagrams.json");
const markdown = new MarkdownIt();

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

async function walk(directory) {
  const { readdir } = await import("node:fs/promises");
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(path)));
    else if (entry.isFile() && entry.name.endsWith(".md")) files.push(path);
  }
  return files;
}

function contentType(path) {
  if (extname(path) === ".mjs" || extname(path) === ".js") return "text/javascript; charset=utf-8";
  if (extname(path) === ".css") return "text/css; charset=utf-8";
  if (extname(path) === ".json") return "application/json; charset=utf-8";
  return "application/octet-stream";
}

const server = createServer(async (request, response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url, "http://127.0.0.1").pathname);
    if (pathname === "/") {
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      response.end("<!doctype html><html><head><meta charset=\"utf-8\"></head><body>Local Mermaid renderer</body></html>");
      return;
    }
    const path = pathname.startsWith("/node_modules/")
      ? resolve(projectRoot, pathname.slice(1))
      : null;
    if (!path || !path.startsWith(`${resolve(projectRoot, "node_modules")}${sep}`)) {
      response.writeHead(404).end("Not found");
      return;
    }
    response.writeHead(200, { "content-type": contentType(path) });
    response.end(await readFile(path));
  } catch (error) {
    response.writeHead(500).end(String(error));
  }
});

await mkdir(diagramsRoot, { recursive: true });
await mkdir(temporaryRoot, { recursive: true });
const files = await walk(docsRoot);
const diagramSources = new Map();
for (const path of files) {
  const source = await readFile(path, "utf8");
  for (const token of markdown.parse(source, {}).filter((item) => item.type === "fence" && item.info.trim().toLowerCase() === "mermaid")) {
    diagramSources.set(sha256(token.content), token.content);
  }
}

const address = await new Promise((resolveAddress, reject) => {
  server.once("error", reject);
  server.listen(0, "127.0.0.1", () => resolveAddress(server.address()));
});
let browser;
try {
  const executablePath = process.env.CHROMIUM_PATH || "/usr/bin/chromium";
  if (!existsSync(executablePath)) {
    throw new Error(`Chromium was not found at ${executablePath}. Set CHROMIUM_PATH to a local Chromium executable.`);
  }
  browser = await chromium.launch({ executablePath, headless: true, args: ["--no-sandbox"] });
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${address.port}/`);
  const manifest = {};
  for (const [hash, source] of diagramSources) {
    const svg = await page.evaluate(async ({ hash, source }) => {
      const { default: mermaid } = await import("/node_modules/mermaid/dist/mermaid.esm.min.mjs");
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: "strict",
        theme: "neutral",
        htmlLabels: false,
        deterministicIds: true,
        deterministicIDSeed: hash,
      });
      const result = await mermaid.render(`diagram-${hash.slice(0, 16)}`, source);
      return result.svg;
    }, { hash, source });
    const name = `${hash}.svg`;
    await writeFile(resolve(temporaryRoot, name), svg, "utf8");
    manifest[hash] = `diagrams/${name}`;
    console.log(`Rendered ${hash.slice(0, 12)}.svg`);
  }
  const temporaryManifest = `${manifestPath}.${process.pid}.tmp`;
  await writeFile(temporaryManifest, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  for (const name of Object.values(manifest)) {
    const fileName = name.slice("diagrams/".length);
    await rename(resolve(temporaryRoot, fileName), resolve(diagramsRoot, fileName));
  }
  await rename(temporaryManifest, manifestPath);
  console.log(`Rendered ${diagramSources.size} diagrams into docs/public/diagrams`);
} finally {
  if (browser) await browser.close();
  server.close();
  await rm(temporaryRoot, { recursive: true, force: true });
}
