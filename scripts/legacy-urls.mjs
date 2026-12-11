import { writeFile } from 'node:fs/promises'
import { posix } from 'node:path'
import manifest from '../book.json' with { type: 'json' }
import { basePath, pageUrl } from '../book/paths.mjs'

await Promise.all(manifest.pages.map(async ({ path }) => {
  if (posix.basename(path) === 'index.md') return

  const target = `${basePath}${pageUrl(path)}`
  await writeFile(`dist/${path.replace(/\.md$/, '.html')}`, `<!doctype html>
<html lang="en"><meta charset="utf-8"><title>Page moved</title>
<link rel="canonical" href="${target}">
<script>location.replace(${JSON.stringify(target)} + location.search + location.hash)</script>
<p><a href="${target}">Continue to the documentation</a></p></html>\n`)
}))
