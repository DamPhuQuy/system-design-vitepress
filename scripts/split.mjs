#!/usr/bin/env node

import { createHash } from 'node:crypto'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const docsRoot = path.join(projectRoot, 'docs')
const sourcePath = process.argv[2] ?? path.join(projectRoot, 'source', 'SystemDesign_EN.md')

const sourceBuffer = await readFile(path.resolve(sourcePath))
const source = sourceBuffer.toString('utf8')
if (!Buffer.from(source, 'utf8').equals(sourceBuffer)) {
  throw new Error('The source is not valid UTF-8 and cannot be split safely.')
}

const hash = (buffer) => createHash('sha256').update(buffer).digest('hex')
const slug = (value) => value
  .normalize('NFKD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-|-$/g, '')

const bundledSourcePath = path.join(projectRoot, 'source', 'SystemDesign_EN.md')
const canonicalSource = path.resolve(sourcePath) === bundledSourcePath
  ? sourceBuffer
  : await readFile(bundledSourcePath).catch((error) => {
    if (error.code !== 'ENOENT') throw error
    return null
  })
if (!canonicalSource || !canonicalSource.equals(sourceBuffer)) {
  await mkdir(path.dirname(bundledSourcePath), { recursive: true })
  await writeFile(bundledSourcePath, sourceBuffer)
}

const lines = []
let offset = 0
for (const line of source.split(/(?<=\n)/)) {
  lines.push({ text: line.replace(/\r?\n$/, ''), start: offset, end: offset + Buffer.byteLength(line) })
  offset += Buffer.byteLength(line)
}

const headings = []
let fence = null
for (let index = 0; index < lines.length; index += 1) {
  const text = lines[index].text
  const fenceMatch = text.match(/^ {0,3}(`{3,}|~{3,})(.*)$/)
  if (fence) {
    if (fenceMatch && fenceMatch[1][0] === fence.char && fenceMatch[1].length >= fence.length && /^\s*$/.test(fenceMatch[2])) {
      fence = null
    }
    continue
  }
  if (fenceMatch) {
    fence = { char: fenceMatch[1][0], length: fenceMatch[1].length }
    continue
  }
  const heading = text.match(/^ {0,3}(#{2,3})\s+(.+?)\s*#*\s*$/)
  if (heading) {
    headings.push({
      level: heading[1].length,
      title: heading[2].trim(),
      lineIndex: index,
      start: lines[index].start,
    })
  }
}

if (fence) throw new Error('Unclosed fenced code block in the source.')
const chapterHeadings = headings.filter((heading) => heading.level === 2)
if (!chapterHeadings.length || chapterHeadings[0].start === 0) {
  throw new Error('Expected an introductory section before the first level-two heading.')
}

function precedingAnchorStart(heading) {
  let index = heading.lineIndex - 1
  let sawAnchor = false
  while (index >= 0 && (lines[index].text.trim() === '' || /^\s*<a\s+id=["'][^"']+["']\s*><\/a>\s*$/.test(lines[index].text))) {
    if (/^\s*<a\s+id=/.test(lines[index].text)) sawAnchor = true
    index -= 1
  }
  return sawAnchor ? lines[index + 1].start : heading.start
}

function chapterIdentity(heading) {
  const number = heading.title.match(/^(\d+)(?:\.|\s)/)
  const appendix = heading.title.match(/^Appendix\s+([A-D])/i)
  if (number) return { id: number[1].padStart(2, '0'), label: number[1] }
  if (appendix) return { id: `appendix-${appendix[1].toLowerCase()}`, label: `appendix-${appendix[1].toLowerCase()}` }
  return { id: `section-${slug(heading.title)}`, label: 'section' }
}

const pageDefinitions = []
const introEnd = precedingAnchorStart(chapterHeadings[0])
pageDefinitions.push({
  start: 0,
  end: introEnd,
  path: 'index.md',
  title: 'System design',
  group: 'Introduction',
})

for (let chapterIndex = 0; chapterIndex < chapterHeadings.length; chapterIndex += 1) {
  const chapter = chapterHeadings[chapterIndex]
  const chapterEnd = chapterIndex + 1 < chapterHeadings.length
    ? precedingAnchorStart(chapterHeadings[chapterIndex + 1])
    : sourceBuffer.length
  const chapterStart = precedingAnchorStart(chapter)
  const chapterSections = headings.filter((heading) =>
    heading.level === 3 && heading.start > chapter.start && heading.start < chapterEnd)
  const identity = chapterIdentity(chapter)
  const chapterDirectory = `chapters/${identity.id}-${slug(chapter.title.replace(/^(?:\d+\.?\s*|Appendix\s+[A-D]\.?\s*)/i, ''))}`
  const chapterTitle = chapter.title
  const firstSectionStart = chapterSections.length
    ? precedingAnchorStart(chapterSections[0])
    : chapterEnd

  pageDefinitions.push({
    start: chapterStart,
    end: firstSectionStart,
    path: `${chapterDirectory}/index.md`,
    title: chapterTitle,
    group: chapterTitle,
  })

  for (let sectionIndex = 0; sectionIndex < chapterSections.length; sectionIndex += 1) {
    const section = chapterSections[sectionIndex]
    const start = precedingAnchorStart(section)
    const end = sectionIndex + 1 < chapterSections.length
      ? precedingAnchorStart(chapterSections[sectionIndex + 1])
      : chapterEnd
    const sectionPrefix = String(sectionIndex + 1).padStart(2, '0')
    pageDefinitions.push({
      start,
      end,
      path: `${chapterDirectory}/${sectionPrefix}-${slug(section.title) || 'section'}.md`,
      title: section.title,
      group: chapterTitle,
    })
  }
}

pageDefinitions.sort((a, b) => a.start - b.start)
if (pageDefinitions[0].start !== 0 || pageDefinitions.at(-1).end !== sourceBuffer.length) {
  throw new Error('Page boundaries do not cover the complete source.')
}
for (let index = 1; index < pageDefinitions.length; index += 1) {
  if (pageDefinitions[index - 1].end !== pageDefinitions[index].start) {
    throw new Error(`Non-contiguous page boundary before ${pageDefinitions[index].path}.`)
  }
}

await mkdir(docsRoot, { recursive: true })

const manifestPath = path.join(projectRoot, 'book.json')
let previousGeneratedPaths = []
try {
  const previousManifest = JSON.parse(await readFile(manifestPath, 'utf8'))
  previousGeneratedPaths = (previousManifest.pages ?? [])
    .map((page) => page.path)
    .filter((pagePath) => typeof pagePath === 'string')
    .filter((pagePath) => pagePath === 'index.md' || pagePath.startsWith('chapters/'))
} catch (error) {
  if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error
}

const pages = []
const generatedBuffers = []
for (const definition of pageDefinitions) {
  const content = sourceBuffer.subarray(definition.start, definition.end)
  const outputPath = path.join(docsRoot, definition.path)
  await mkdir(path.dirname(outputPath), { recursive: true })
  await writeFile(outputPath, content)
  generatedBuffers.push(await readFile(outputPath))
  const text = content.toString('utf8')
  const anchors = []
  for (const match of text.matchAll(/<a\s+id=["']([^"']+)["']\s*><\/a>/g)) {
    anchors.push(match[1])
  }
  pages.push({
    path: definition.path,
    title: definition.title,
    group: definition.group,
    sha256: hash(content),
    bytes: content.length,
    sourceStart: definition.start,
    sourceEnd: definition.end,
    anchors,
  })
}

const manifest = {
  source: {
    path: 'source/SystemDesign_EN.md',
    sha256: hash(sourceBuffer),
    bytes: sourceBuffer.length,
  },
  pages,
}
await writeFile(path.join(projectRoot, 'book.json'), `${JSON.stringify(manifest, null, 2)}\n`)

const currentGeneratedPaths = new Set(pages.map((page) => page.path))
for (const oldPath of previousGeneratedPaths) {
  if (currentGeneratedPaths.has(oldPath)) continue
  const oldFile = path.resolve(docsRoot, oldPath)
  if (!oldFile.startsWith(`${docsRoot}${path.sep}`) && oldFile !== path.join(docsRoot, 'index.md')) continue
  await rm(oldFile, { force: true })
}

const rebuilt = Buffer.concat(generatedBuffers)
if (!rebuilt.equals(sourceBuffer)) throw new Error('Generated pages do not reconstruct the source byte-for-byte.')

console.log(`Split ${sourceBuffer.length} source bytes into ${pages.length} Markdown pages.`)
console.log(`Source SHA-256 ${manifest.source.sha256}`)
