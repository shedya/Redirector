import { defineEventHandler, setResponseHeader, setResponseStatus } from 'h3'
import { MCP_PROTOCOL_VERSION } from '../utils/mcp-server'

export default defineEventHandler((event) => {
  setResponseHeader(event, 'Allow', 'POST')
  setResponseHeader(event, 'MCP-Protocol-Version', MCP_PROTOCOL_VERSION)
  setResponseStatus(event, 405)
  return {
    error: 'Method Not Allowed',
    message: 'Redirector MCP endpoint uses stateless Streamable HTTP over POST /api/mcp with Authorization: Bearer <token>.',
  }
})
