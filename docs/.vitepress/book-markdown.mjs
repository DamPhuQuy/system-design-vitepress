import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import katex from "katex";
import texmath from "markdown-it-texmath";

const diagramsFile = fileURLToPath(new URL("./diagrams.json", import.meta.url));

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function escapeHtml(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function normalizeBase(base) {
  const value = base || "/";
  return `/${value.replace(/^\/+|\/+$/g, "")}${value === "/" ? "" : "/"}`;
}

/**
 * Render the book's TeX with KaTeX and turn Mermaid fences into local SVGs.
 * Mermaid source remains in the Markdown and is available in a disclosure
 * below each pre-rendered diagram.
 *
 * @param {import('markdown-it').default} md
 * @param {{base?: string}} [options]
 */
export function bookMarkdown(md, { base = "/" } = {}) {
  md.use(texmath, {
    engine: katex,
    delimiters: "dollars",
    katexOptions: {
      output: "htmlAndMathml",
      throwOnError: false,
      strict: "ignore",
      trust: false,
      maxExpand: 1000,
      maxSize: 20,
    },
  });

  const mathOptions = {
    output: "htmlAndMathml",
    throwOnError: false,
    strict: "ignore",
    trust: false,
    maxExpand: 1000,
    maxSize: 20,
  };
  md.renderer.rules.math_inline = (tokens, index) =>
    `<span class="book-math-inline" v-pre>${katex.renderToString(tokens[index].content, { ...mathOptions, displayMode: false })}</span>`;
  md.renderer.rules.math_block = (tokens, index) =>
    `<div class="book-math-display" v-pre>${katex.renderToString(tokens[index].content, { ...mathOptions, displayMode: true })}</div>\n`;
  md.renderer.rules.math_block_eqno = (tokens, index) =>
    `<div class="book-math-display" v-pre>${katex.renderToString(tokens[index].content, { ...mathOptions, displayMode: true })}</div>\n`;

  let diagrams = {};
  try {
    diagrams = JSON.parse(readFileSync(diagramsFile, "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }

  const originalFence = md.renderer.rules.fence;
  const originalInlineCode = md.renderer.rules.code_inline;
  const escapeVueInterpolation = (html) => html.replaceAll("{{", "&#123;&#123;");
  const siteBase = normalizeBase(base);
  md.renderer.rules.fence = (tokens, index, renderOptions, env, self) => {
    const token = tokens[index];
    if (token.info.trim().toLowerCase() !== "mermaid") {
      const html = originalFence
        ? originalFence(tokens, index, renderOptions, env, self)
        : self.renderToken(tokens, index, renderOptions);
      return escapeVueInterpolation(html);
    }

    const source = token.content;
    const hash = sha256(source);
    const asset = diagrams[hash];
    const sourceHtml = `<details class="book-diagram-source"><summary>Mermaid source</summary><pre><code>${escapeHtml(source)}</code></pre></details>`;
    if (!asset) {
      return `<figure class="book-diagram"><figcaption>Diagram source</figcaption><pre><code class="language-mermaid">${escapeHtml(source)}</code></pre>${sourceHtml}</figure>`;
    }

    const imageUrl = escapeHtml(JSON.stringify(`${siteBase}${asset}`));
    return `<figure class="book-diagram"><img :src="${imageUrl}" alt="System design diagram. Expand Mermaid source for its textual description.">${sourceHtml}</figure>`;
  };
  md.renderer.rules.code_inline = (tokens, index, renderOptions, env, self) => {
    const html = originalInlineCode
      ? originalInlineCode(tokens, index, renderOptions, env, self)
      : `<code>${self.renderInlineAsText(tokens[index].content)}</code>`;
    return escapeVueInterpolation(html);
  };
}
