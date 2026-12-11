#!/usr/bin/env node

import { createHash } from 'node:crypto'
import { readdir, readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { pageUrl } from '../book/paths.mjs'

const projectRoot = process.cwd()
const docsRoot = path.join(projectRoot, 'docs')
const manifestPath = path.join(projectRoot, 'book.json')
const args = process.argv.slice(2)
const sourceArg = valueOf('--source') ?? args.find((arg, index) => {
  if (arg.startsWith('--')) return false
  return !['--source', '--dist', '--base'].some((flag) => args.indexOf(flag) + 1 === index)
})
const distArg = valueOf('--dist')
const base = normalizeBase(valueOf('--base') ?? '/')

function valueOf(flag) {
  const index = args.indexOf(flag)
  return index < 0 ? undefined : args[index + 1]
}

function normalizeBase(value) {
  const leading = value.startsWith('/') ? value : `/${value}`
  return leading.endsWith('/') ? leading : `${leading}/`
}

function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex')
}

function fail(message) {
  throw new Error(message)
}

function decodeHtml(value) {
  return value
    .replaceAll('&amp;', '&')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
}

function attributes(tag) {
  const result = new Map()
  const pattern = /([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g
  let match
  while ((match = pattern.exec(tag)) !== null) {
    result.set(match[1].toLowerCase(), decodeHtml(match[2] ?? match[3] ?? match[4] ?? ''))
  }
  return result
}

async function verifySource(manifest) {
  const pageBuffers = []
  const pagePaths = new Set()
  for (const page of manifest.pages) {
    if (!page.path || !page.path.endsWith('.md')) fail(`Invalid page path: ${page.path}`)
    if (pagePaths.has(page.path)) fail(`Duplicate page path: ${page.path}`)
    pagePaths.add(page.path)

    const absolutePath = path.resolve(docsRoot, page.path.replace(/^docs\//, ''))
    if (!absolutePath.startsWith(`${docsRoot}${path.sep}`)) fail(`Page path escapes docs: ${page.path}`)
    const contents = await readFile(absolutePath)
    if (sha256(contents) !== page.sha256) fail(`Page hash mismatch: ${page.path}`)
    if (Number.isInteger(page.bytes) && contents.length !== page.bytes) fail(`Page byte count mismatch: ${page.path}`)
    pageBuffers.push(contents)
  }

  const actualMarkdown = await listMarkdown(docsRoot)
  const listedMarkdown = new Set([...pagePaths].map((page) => page.replace(/^docs\//, '')))
  const unlisted = actualMarkdown.filter((page) => !listedMarkdown.has(page))
  if (unlisted.length) fail(`Markdown pages missing from book.json: ${unlisted.join(', ')}`)

  const combined = Buffer.concat(pageBuffers)
  if (manifest.source.bytes !== combined.length) {
    fail(`Combined byte count mismatch: expected ${manifest.source.bytes}, got ${combined.length}`)
  }
  const combinedHash = sha256(combined)
  if (manifest.source.sha256 !== combinedHash) {
    fail(`Combined source hash mismatch: expected ${manifest.source.sha256}, got ${combinedHash}`)
  }

  if (sourceArg) {
    const original = await readFile(path.resolve(projectRoot, sourceArg))
    if (!original.equals(combined)) fail('Concatenated pages differ from the supplied source file')
  } else if (manifest.source.path) {
    const original = await readFile(path.resolve(projectRoot, manifest.source.path))
    if (!original.equals(combined)) fail('Concatenated pages differ from the source path recorded in book.json')
  }

  console.log(`Source integrity passed: ${manifest.pages.length} pages, ${combined.length} bytes, SHA-256 ${combinedHash}`)
  return combined
}

async function listMarkdown(directory, relative = '') {
  const entries = await readdir(directory, { withFileTypes: true })
  const files = []
  for (const entry of entries) {
    const child = path.join(directory, entry.name)
    const childRelative = path.join(relative, entry.name)
    if (entry.isDirectory()) files.push(...await listMarkdown(child, childRelative))
    else if (entry.isFile() && entry.name.endsWith('.md')) files.push(childRelative.split(path.sep).join('/'))
  }
  return files
}

async function exists(filePath) {
  try {
    return (await stat(filePath)).isFile()
  } catch {
    return false
  }
}

function getRenderedAnchors(html) {
  const anchors = new Set()
  const duplicates = new Set()
  for (const match of html.matchAll(/\sid\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
    const id = decodeHtml(match[1] ?? match[2] ?? '')
    if (anchors.has(id)) duplicates.add(id)
    anchors.add(id)
  }
  if (duplicates.size) fail(`Duplicate rendered IDs: ${[...duplicates].slice(0, 10).join(', ')}`)
  return anchors
}

async function verifyRendered(manifest, combined) {
  const distRoot = path.resolve(projectRoot, distArg ?? 'dist')
  const pages = new Map()
  const routeMap = new Map()
  const explicitAnchors = manifest.pages.flatMap((page) => page.anchors ?? [])
  if (explicitAnchors.length !== 255 || new Set(explicitAnchors).size !== 255) {
    fail(`Expected 255 unique source anchors, manifest lists ${explicitAnchors.length}`)
  }

  for (const page of manifest.pages) {
    const route = pageUrl(page.path)
    const htmlPath = path.join(distRoot, route, 'index.html')
    if (!(await exists(htmlPath))) fail(`Rendered page is missing: ${path.relative(distRoot, htmlPath)}`)
    const html = await readFile(htmlPath, 'utf8')
    const anchors = getRenderedAnchors(html)
    for (const id of page.anchors ?? []) {
      if (!anchors.has(id)) fail(`Explicit source anchor #${id} is missing from rendered page ${page.path}`)
    }
    pages.set(page.path, { page, html, anchors })
    routeMap.set(route, page.path)
    routeMap.set(`${route}index.html`, page.path)
    const legacyPath = page.path.replace(/\.md$/, '.html')
    if (path.posix.basename(legacyPath) !== 'index.html') {
      const redirect = await readFile(path.join(distRoot, legacyPath), 'utf8')
      const target = `${base}${route.slice(1)}`
      if (!redirect.includes(`location.replace(${JSON.stringify(target)} + location.search + location.hash)`)) {
        fail(`Legacy URL does not preserve fragments: ${legacyPath}`)
      }
    }
  }

  let linkCount = 0
  const renderedFragmentCounts = new Map()
  const failures = []
  for (const { page, html } of pages.values()) {
    const currentRoute = pageUrl(page.path)
    const elements = [...html.matchAll(/<(a|img|source|script|link)\b[^>]*>/gi)]
    for (const match of elements) {
      const attrs = attributes(match[0])
      const element = match[1].toLowerCase()
      if (element === 'link' && ['preconnect', 'dns-prefetch'].includes(attrs.get('rel'))) continue
      const href = element === 'a' ? attrs.get('href') : attrs.get('src') ?? attrs.get('href')
      if (!href || /^(?:https?:|mailto:|tel:|data:|javascript:)/i.test(href)) continue
      if (href.startsWith('//')) continue
      linkCount += 1

      let destination
      try {
        destination = new URL(href, `https://docs.invalid${base}${currentRoute.slice(1)}`)
      } catch {
        failures.push(`${page.path}: invalid href ${href}`)
        continue
      }

      if (!destination.pathname.startsWith(base)) {
        failures.push(`${page.path}: href escapes configured base ${base}: ${href}`)
        continue
      }

      const route = `/${decodeURIComponent(destination.pathname.slice(base.length))}`
      const targetPage = routeMap.get(route)
      if (!targetPage) {
        const relative = decodeURIComponent(destination.pathname.slice(base.length)).replace(/^\/+/, '')
        const assetPath = path.resolve(distRoot, relative)
        if (route.endsWith('/') || path.extname(relative) === '.html' || path.extname(relative) === '.htm') {
          failures.push(`${page.path}: local page route is not in book.json: ${href}`)
        } else if (!assetPath.startsWith(`${distRoot}${path.sep}`) || !(await exists(assetPath))) {
          failures.push(`${page.path}: local asset is missing from the build: ${href}`)
        }
        continue
      }
      if (element === 'a' && destination.hash) {
        const id = decodeURIComponent(destination.hash.slice(1))
        renderedFragmentCounts.set(id, (renderedFragmentCounts.get(id) ?? 0) + 1)
        if (!pages.get(targetPage).anchors.has(id)) failures.push(`${page.path}: missing #${id} in ${targetPage}`)
      }
    }
  }

  if (failures.length) fail(`Rendered internal links failed (${failures.length}):\n${failures.slice(0, 30).join('\n')}`)
  console.log(`Rendered links passed: ${pages.size} pages, ${linkCount} in-site links, base ${base}`)

  const searchIndex = JSON.parse(await readFile(path.join(distRoot, 'search-index.json'), 'utf8'))
  if (searchIndex.type !== 'advanced') fail('Fumadocs search index is missing or invalid')

  const fullSource = combined.toString('utf8')
  const sourceFragmentCounts = new Map()
  for (const match of fullSource.matchAll(/\]\(#([^\s)]+)/g)) {
    const id = decodeURIComponent(match[1])
    sourceFragmentCounts.set(id, (sourceFragmentCounts.get(id) ?? 0) + 1)
  }
  if (sourceFragmentCounts.size !== 255 || [...sourceFragmentCounts.values()].reduce((sum, count) => sum + count, 0) !== 806) {
    fail(`Expected 806 authored fragment links to 255 anchors, found ${[...sourceFragmentCounts.values()].reduce((sum, count) => sum + count, 0)} links to ${sourceFragmentCounts.size} anchors`)
  }
  for (const [id, count] of sourceFragmentCounts) {
    if ((renderedFragmentCounts.get(id) ?? 0) < count) fail(`Rendered site lost one or more of the ${count} authored links to #${id}`)
  }
  const sourceMermaid = [...fullSource.matchAll(/^\s*\x60{3,}mermaid\s*$/gim)].length
  const { default: MarkdownIt } = await import('markdown-it')
  const { default: texmath } = await import('markdown-it-texmath')
  const parser = new MarkdownIt().use(texmath, { delimiters: 'dollars' })
  function countFormulas(tokens) {
    return tokens.reduce((count, token) => count +
      (token.type.startsWith('math_') ? 1 : 0) +
      (token.children ? countFormulas(token.children) : 0), 0)
  }
  const sourceMath = countFormulas(parser.parse(fullSource, {}))
  const allHtml = [...pages.values()].map(({ html }) => html).join('\n')
  const renderedMermaid = (allHtml.match(/<figure class="book-diagram"/gi) ?? []).length
  const renderedSvgImages = (allHtml.match(/<img\b[^>]*src="[^"]+\.svg(?:\?[^"]*)?"/gi) ?? []).length
  const renderedMath = (allHtml.match(/class="katex"/gi) ?? []).length
  if (renderedMermaid !== sourceMermaid) fail(`Rendered ${renderedMermaid} Mermaid containers for ${sourceMermaid} source diagrams`)
  if (renderedSvgImages !== 9) fail(`Expected 9 rendered SVG diagrams, found ${renderedSvgImages}`)
  if (renderedMath !== sourceMath) fail(`Rendered ${renderedMath} KaTeX expressions for ${sourceMath} source expressions`)
  if (/class="[^"]*katex-error/i.test(allHtml)) fail('Rendered math contains a KaTeX error')
  const highlightedBlocks = [...allHtml.matchAll(/<pre class="shiki [^"]*"[^>]*>[\s\S]*?<\/pre>/g)]
  if (!highlightedBlocks.length) fail('The rendered site has no highlighted code blocks')
  for (const [block] of highlightedBlocks) {
    const [openingTag] = block.split('>', 1)
    if (!openingTag.includes('--shiki-light-bg:') || !openingTag.includes('--shiki-dark-bg:') ||
        /style="(?:[^"]*;)?(?:color|background-color):/.test(block)) {
      fail('Shiki code must use theme variables for light and dark colors')
    }
  }
  console.log(`Syntax checks passed: 806 authored fragment links, ${sourceMermaid} source Mermaid blocks, ${renderedSvgImages} SVG diagrams, ${renderedMath} rendered math expressions`)
}

async function main() {
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
  if (!manifest.source || !Array.isArray(manifest.pages) || manifest.pages.length === 0) {
    fail('book.json must contain source metadata and a non-empty ordered pages array')
  }
  const combined = await verifySource(manifest)
  if (distArg) await verifyRendered(manifest, combined)
  else console.log('Pass --dist <directory> to verify the rendered site and in-page links.')
}

main().catch((error) => {
  console.error(`Verification failed: ${error.message}`)
  process.exitCode = 1
})
