import { createHash } from "node:crypto";
import MarkdownIt from "markdown-it";
import anchor from "markdown-it-anchor";
import katex from "katex";
import texmath from "markdown-it-texmath";
import { createHighlighter } from "shiki";
import diagrams from "./diagrams.json" with { type: "json" };
import manifest from "../book.json" with { type: "json" };
import { bookLinks } from "./links.mjs";
import { basePath } from "./paths.mjs";

const mathOptions = {
  output: "htmlAndMathml",
  throwOnError: false,
  strict: "ignore",
  trust: false,
  maxExpand: 1000,
  maxSize: 20,
};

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

// Match the published heading fragments so existing bookmarks still land on the same headings.
function slugify(text) {
  return text.normalize("NFKD")
    .replace(/[\u0300-\u036f\u0000-\u001f]/g, "")
    .replace(/[\s~`!@#$%^&*()\-_+=[\]{}|\\;:"'“”‘’<>,.?/]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/^(\d)/, "_$1")
    .toLowerCase();
}

const md = new MarkdownIt({ html: true, linkify: true });
md.use(texmath, { engine: katex, delimiters: "dollars", katexOptions: mathOptions });
md.use(anchor, {
  slugify,
  permalink: anchor.permalink.ariaHidden({ symbol: "#", class: "heading-anchor" }),
});
md.use(bookLinks, manifest);

md.renderer.rules.math_inline = (tokens, index) =>
  katex.renderToString(tokens[index].content, mathOptions);
md.renderer.rules.math_block = md.renderer.rules.math_block_eqno = (tokens, index) =>
  katex.renderToString(tokens[index].content, { ...mathOptions, displayMode: true });

const renderFence = md.renderer.rules.fence;
md.renderer.rules.fence = (tokens, index, options, env, renderer) => {
  const { info, content } = tokens[index];
  if (info.trim().toLowerCase() !== "mermaid") {
    return renderFence(tokens, index, options, env, renderer);
  }

  const asset = diagrams[sha256(content)];
  const code = `<pre><code>${escapeHtml(content)}</code></pre>`;
  const diagram = asset
    ? `<img src="${basePath}/${asset}" alt="System design diagram. Expand Mermaid source for its textual description."><details class="book-diagram-source"><summary>Mermaid source</summary>${code}</details>`
    : `<figcaption>Mermaid source</figcaption>${code}`;
  return `<figure class="book-diagram">${diagram}</figure>`;
};

let highlighter;

function inlineText(token) {
  return token.children.map((child) => {
    if (["text", "code_inline", "math_inline"].includes(child.type)) return child.content;
    return child.type.endsWith("break") ? " " : "";
  }).join("").trim();
}

export function parsePage(markdown, env) {
  const tokens = md.parse(markdown, env);
  const toc = [];
  const headings = [];
  const contents = [];
  let heading;

  for (const [index, token] of tokens.entries()) {
    if (token.type === "heading_open") {
      const title = inlineText(tokens[index + 1]);
      const depth = Number(token.tag[1]);
      heading = token.attrGet("id");
      headings.push({ id: heading, content: title });
      if (depth >= 2 && depth <= 4) toc.push({ title, url: `#${heading}`, depth });
    } else if (token.type === "inline" && tokens[index - 1]?.type !== "heading_open") {
      const content = inlineText(token);
      if (content) contents.push({ heading, content });
    }
  }

  return { tokens, toc, structuredData: { headings, contents } };
}

export async function renderPage(tokens, env) {
  highlighter ??= createHighlighter({
    themes: ["github-light", "github-dark"],
    langs: ["bash", "c", "dockerfile", "http", "java", "javascript", "json", "nginx", "python", "sql", "yaml"],
  });
  const code = await highlighter;
  const languages = code.getLoadedLanguages();
  return md.renderer.render(tokens, {
    ...md.options,
    highlight: (source, lang) => languages.includes(lang) ? code.codeToHtml(source, {
      lang,
      themes: { light: "github-light", dark: "github-dark" },
      defaultColor: false,
    }) : "",
  }, env);
}
