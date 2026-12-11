import { notFound } from 'next/navigation'
import { DocsBody, DocsPage } from 'fumadocs-ui/layouts/docs/page'
import { parsePage, renderPage } from '../../book/markdown.mjs'
import { readPage, source } from '../../book/source.mjs'

export const dynamicParams = false

export function generateStaticParams() {
  return source.generateParams('slug')
}

export async function generateMetadata({ params }) {
  const page = source.getPage((await params).slug)
  if (!page) notFound()
  return { title: page.slugs.length ? page.data.title : { absolute: page.data.title } }
}

export default async function Page({ params }) {
  const page = source.getPage((await params).slug)
  if (!page) notFound()

  const env = { relativePath: page.path }
  const { tokens, toc } = parsePage(await readPage(page.path), env)
  const html = await renderPage(tokens, env)

  return (
    <DocsPage toc={toc}>
      <DocsBody className="book-content" dangerouslySetInnerHTML={{ __html: html }} />
    </DocsPage>
  )
}
