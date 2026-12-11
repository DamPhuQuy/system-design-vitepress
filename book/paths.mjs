export const basePath = (process.env.DOCS_BASE || '/').replace(/\/$/, '')

export function pageUrl(markdownPath) {
  const route = markdownPath.replace(/\.md$/, '').replace(/(^|\/)index$/, '$1')
  return route ? `/${route.replace(/\/$/, '')}/` : '/'
}
