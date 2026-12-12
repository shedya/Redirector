import { createError, defineEventHandler, setResponseHeader } from 'h3'
import { isAdminEnabled } from '../utils/cf-env'
import { verifyAccessRequest } from '../utils/access-jwt'

export default defineEventHandler(async (event) => {
  const path = event.path || ''
  if (!path.startsWith('/api/')) {
    return
  }

  // Always prevent edge/browser caching on API responses (CF _headers does not apply to Workers)
  setResponseHeader(event, 'Cache-Control', 'no-store')
  setResponseHeader(event, 'X-Content-Type-Options', 'nosniff')

  // Prerender-only internal data endpoints are disabled at runtime on Workers
  if (path.startsWith('/api/_build/')) {
    if (!import.meta.prerender && process.env.NITRO_PRERENDER !== 'true') {
      throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    }
    return
  }

  if (!isAdminEnabled(event)) {
    throw createError({ statusCode: 404, statusMessage: 'Admin API is disabled on this deployment.' })
  }

  // /api/mcp uses its own strict Bearer Token (SHA-256 hash in D1 or MCP_API_TOKEN env)
  // so remote MCP clients can connect directly or behind a Cloudflare Access Service Token.
  if (path === '/api/mcp' || path.startsWith('/api/mcp?') || path.startsWith('/api/mcp/')) {
    return
  }

  const identity = await verifyAccessRequest(event)
  event.context.auth = identity
})
