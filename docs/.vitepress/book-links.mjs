import fs from 'node:fs'
import path from 'node:path'

function loadAnchorOwners(projectRoot) {
  const docsDir = path.join(projectRoot, 'docs')
  const manifest = JSON.parse(
    fs.readFileSync(path.join(projectRoot, 'book.json'), 'utf8')
  )
  const owners = new Map()

  for (const page of manifest.pages ?? []) {
    const relativePath = page.path.replaceAll('\\', '/')
    for (const id of page.anchors ?? []) {
      const existing = owners.get(id) ?? []
      existing.push(relativePath)
      owners.set(id, existing)
    }
  }

  return { docsDir, owners }
}

function localMarkdownPath(from, to) {
  const relative = path.posix.relative(path.posix.dirname(from), to)
  return relative.startsWith('.') ? relative : `./${relative}`
}

/**
 * Route legacy same-document fragments to the Markdown page that owns each ID.
 * Install as `markdown: { config: (md) => bookLinks(md) }` in VitePress.
 * Relative Markdown URLs let VitePress apply its normal route and base handling.
 */
export function bookLinks(md, { projectRoot = process.cwd() } = {}) {
  const { owners } = loadAnchorOwners(path.resolve(projectRoot))

  md.core.ruler.after('inline', 'system-design-book-links', (state) => {
    const source = state.env.relativePath?.replaceAll('\\', '/')
    if (!source) return

    for (const block of state.tokens) {
      if (block.type !== 'inline' || !block.children) continue

      for (const token of block.children) {
        if (token.type !== 'link_open') continue

        const href = token.attrGet('href')
        if (!href?.startsWith('#')) continue

        let fragment
        try {
          fragment = decodeURIComponent(href.slice(1))
        } catch {
          continue
        }

        const candidates = owners.get(fragment)
        if (!candidates?.length) continue

        const target = candidates.includes(source)
          ? source
          : candidates.length === 1
            ? candidates[0]
            : undefined

        if (!target || target === source) continue

        token.attrSet('href', `${localMarkdownPath(source, target)}${href}`)
      }
    }
  })
}
