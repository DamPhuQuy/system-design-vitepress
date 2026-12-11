# System design · Fumadocs

This project contains the English book and a ready-to-read static site. The 270 Markdown pages follow the original order. Each chapter and appendix has a landing page. Each level-three section inside a chapter or appendix has its own file. The opening pages and original contents stay together in `docs/index.md`.

## Read the included site

Extract the full archive. From the `system-design-vitepress` directory, serve `dist/` with a local HTTP server. With Python 3 installed, run the following command and open [the local site](http://127.0.0.1:8000/).

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory dist
```

Choose a chapter in the sidebar or use the original contents. Use Search to find a term across the book. The included build serves pages, the search index, diagram images and fonts locally. External references and the companion lab download use the URLs in the original book.

## Run Fumadocs

Use Node.js 22.12 or newer and npm. Run these commands from the same directory.

```sh
npm ci
npm run dev
```

Open the local URL printed by Next.js. To build the static site and preview it at the domain root, run the following commands.

```sh
npm run build
npm run preview
```

The output is `dist/`. To host under a URL prefix, build with that prefix. This example uses a POSIX shell and a deployment at `/reading/`.

```sh
DOCS_BASE=/reading/ npm run build
npm run verify -- --dist dist --base /reading/
```

Publish the resulting files at that path. The GitHub Pages workflow uses `/system-design-vitepress/`. Existing `.html` section URLs redirect to the new directory URLs and keep their query strings and heading fragments.

## Locate a section and verify it

| Path | Contents |
|---|---|
| `source/SystemDesign_EN.md` | Exact copy of the supplied manuscript |
| `docs/index.md` | Opening material and original contents |
| `docs/chapters/` | Chapters 0–29, then Appendices A–D. Each directory contains its landing page and section files |
| `book.json` | Ordered page paths, section titles, source byte ranges, SHA-256 hashes and original anchor IDs |
| `app/` | Fumadocs layout, pages and static search endpoint |
| `book/` | Manifest adapter, Markdown renderer and diagram lookup |
| `public/diagrams/` | Nine pre-rendered Mermaid images |
| `scripts/` | Split, verification and diagram regeneration commands |

The split pages are consecutive byte ranges of the original Markdown. They retain its wording, blank lines, headings, original link text and targets, equations and code fences. At build time, the renderer resolves cross-page links to the page containing the original ID. This lets a link such as `#sec-20-4` open the correct page while the source Markdown remains byte-identical.

```sh
npm run verify -- --source source/SystemDesign_EN.md
npm run verify -- --dist dist
```

The first check concatenates the split pages in manifest order and compares the result with the manuscript. The supplied edition is **1,169,924 bytes**. Its SHA-256 is `02f0cc0dbd97ecd64de56f47594c2418d7eca72273a60fe44aa4b8fb02553c19`. The second check also inspects the built site.

## Regenerate from the manuscript

`npm run split` regenerates the pages from `source/SystemDesign_EN.md`. It overwrites the generated pages, so keep manuscript changes in the source file when using this workflow. For this edition, the nine SVG assets are already supplied. After changing Mermaid source, set `CHROMIUM_PATH` to an installed Chromium executable.

```sh
npm run split
CHROMIUM_PATH=/path/to/chromium npm run render:diagrams
npm run build
npm run verify -- --dist dist
```
