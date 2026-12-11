import { readFile } from 'node:fs/promises'
import { join, posix } from 'node:path'
import { loader } from 'fumadocs-core/source'
import manifest from '../book.json' with { type: 'json' }
import { parsePage } from './markdown.mjs'

export function readPage(path) {
  return readFile(join(process.cwd(), 'docs', path), 'utf8')
}

const rootPages = []
const groups = new Map()
const files = manifest.pages.map(({ path, title, group }) => {
  const directory = posix.dirname(path)
  if (directory === '.') rootPages.push(posix.basename(path, '.md'))
  else {
    if (!groups.has(directory)) {
      groups.set(directory, { title: group, pagesIndex: 'index', pages: [] })
      rootPages.push(directory)
    }
    if (posix.basename(path) !== 'index.md') groups.get(directory).pages.push(posix.basename(path, '.md'))
  }

  return {
    type: 'page',
    path,
    data: { title, structuredData: async () => parsePage(await readPage(path), { relativePath: path }).structuredData },
  }
})

files.push({ type: 'meta', path: 'meta.json', data: { pages: rootPages } })
for (const [directory, data] of groups) {
  files.push({ type: 'meta', path: `${directory}/meta.json`, data })
}

export const source = loader({ files }, {
  baseUrl: '/',
  url: (slugs) => slugs.length ? `/${slugs.join('/')}/` : '/',
})
