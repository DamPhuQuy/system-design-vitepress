import { basePath, pageUrl } from './paths.mjs'

export function bookLinks(md, manifest) {
  const owners = new Map()

  for (const page of manifest.pages) {
    for (const id of page.anchors ?? []) {
      const existing = owners.get(id) ?? []
      existing.push(page.path)
      owners.set(id, existing)
    }
  }

  md.core.ruler.after('inline', 'system-design-book-links', (state) => {
    const source = state.env.relativePath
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

        token.attrSet('href', `${basePath}${pageUrl(target)}${href}`)
      }
    }
  })
}
