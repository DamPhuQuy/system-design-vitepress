import { createFromSource } from 'fumadocs-core/search/server'
import { source } from '../../book/source.mjs'

export const dynamic = 'force-static'
export const { staticGET: GET } = createFromSource(source)
