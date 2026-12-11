import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitepress'
import { bookLinks } from './book-links.mjs'
import { bookMarkdown } from './book-markdown.mjs'
import { createNavigation, createPageMetadata } from './navigation.mjs'

const projectRoot = fileURLToPath(new URL('../../', import.meta.url))
const manifest = JSON.parse(readFileSync(new URL('../../book.json', import.meta.url), 'utf8'))
const base = process.env.VITEPRESS_BASE || '/'
if (!base.startsWith('/') || !base.endsWith('/') || base.includes('..') || base.startsWith('//')) {
  throw new Error('VITEPRESS_BASE must be a site path with leading and trailing slashes')
}

export default defineConfig({
  lang: 'en-US',
  title: 'System design',
  description: 'A practical guide to designing, measuring, and operating backend systems',
  base,
  outDir: '../dist',
  cleanUrls: false,
  buildConcurrency: 8,
  metaChunk: true,
  themeConfig: {
    ...createNavigation(manifest),
    search: { provider: 'local' },
    outline: { level: [2, 4], label: 'On this page' },
  },
  transformPageData: createPageMetadata(manifest),
  markdown: {
    // Keep the original language labels for these plain-text query blocks.
    languages: ['promql', 'logql'].map(name => ({ name, scopeName: 'source.' + name, patterns: [] })),
    config(md) {
      bookLinks(md, { projectRoot })
      bookMarkdown(md, { base })
    },
  },
})
