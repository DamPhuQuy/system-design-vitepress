import { DocsLayout } from 'fumadocs-ui/layouts/docs'
import { RootProvider } from 'fumadocs-ui/provider/next'
import { basePath } from '../book/paths.mjs'
import { source } from '../book/source.mjs'
import 'katex/dist/katex.min.css'
import './global.css'

export const metadata = {
  title: { default: 'System design', template: '%s | System design' },
  description: 'A practical guide to designing, measuring, and operating backend systems',
}

export default function Layout({ children }) {
  const formulaIndex = source.getPages().find((page) => /formula index/i.test(page.data.title))
  const links = [{ text: 'Contents', url: '/#contents' }]
  if (formulaIndex) links.push({ text: 'Formula index', url: `${formulaIndex.url}#sd-25` })

  return (
    <html lang="en-US" suppressHydrationWarning>
      <body>
        <RootProvider search={{ options: { type: 'static', api: `${basePath}/search-index.json` } }}>
          <DocsLayout tree={source.pageTree} nav={{ title: 'System design' }} links={links}>
            {children}
          </DocsLayout>
        </RootProvider>
      </body>
    </html>
  )
}
