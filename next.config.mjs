import { fileURLToPath } from 'node:url'
import { PHASE_DEVELOPMENT_SERVER } from 'next/constants.js'
import { basePath } from './book/paths.mjs'

const base = process.env.DOCS_BASE || '/'
if (!/^\/(?:[\w.-]+\/)*$/.test(base) || base.split('/').some((part) => part === '.' || part === '..')) {
  throw new Error('DOCS_BASE must be a site path with leading and trailing slashes')
}

export default (phase) => ({
  basePath,
  output: 'export',
  distDir: phase === PHASE_DEVELOPMENT_SERVER ? '.next' : 'dist',
  trailingSlash: true,
  turbopack: { root: fileURLToPath(new URL('.', import.meta.url)) },
  agentRules: false,
  experimental: { cpus: 4, agentUpgrade: false },
})
