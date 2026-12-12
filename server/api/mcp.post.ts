import {
  createError,
  defineEventHandler,
  getHeader,
  readBody,
  setResponseHeader,
  setResponseStatus,
} from 'h3'
import { getStore } from '../utils/api-helpers'
import { getWorkerEnv } from '../utils/cf-env'
import { extractBearerToken, verifyMcpBearerToken } from '../utils/mcp-auth'
import {
  handleMcpJsonRpcRequest,
  MCP_PROTOCOL_VERSION,
  type JsonRpcRequest,
  type JsonRpcResponse,
} from '../utils/mcp-server'

export default defineEventHandler(async (event) => {
  const store = getStore(event)
  const env = getWorkerEnv(event)
  const settings = await store.getSystemSettings()

  if (settings.mcpEnabled === false) {
    throw createError({
      statusCode: 403,
      statusMessage: 'Forbidden',
      message: '远程 MCP 服务已在后台「系统设置」中关闭。',
    })
  }

  const hasAnyToken = Boolean(settings.mcpTokenHash?.trim() || env.MCP_API_TOKEN?.trim())
  if (!hasAnyToken) {
    setResponseHeader(event, 'WWW-Authenticate', 'Bearer realm="Redirector MCP"')
    throw createError({
      statusCode: 401,
      statusMessage: 'Unauthorized',
      message: '尚未生成 MCP 访问 Token，请先前往管理后台生成 Token。',
    })
  }

  const provided = extractBearerToken(getHeader(event, 'authorization'))
  const verified = await verifyMcpBearerToken({
    providedToken: provided,
    storedHash: settings.mcpTokenHash,
    envToken: env.MCP_API_TOKEN,
  })

  if (!verified.ok) {
    setResponseHeader(event, 'WWW-Authenticate', 'Bearer realm="Redirector MCP", error="invalid_token"')
    throw createError({
      statusCode: 401,
      statusMessage: 'Unauthorized',
      message: '无效或缺失 MCP Bearer Token。',
    })
  }

  const rawBody = await readBody<JsonRpcRequest | JsonRpcRequest[]>(event).catch(() => null)
  if (!rawBody || (typeof rawBody !== 'object')) {
    setResponseStatus(event, 400)
    return {
      jsonrpc: '2.0',
      id: null,
      error: { code: -32700, message: 'Parse error: expected JSON-RPC 2.0 body' },
    }
  }

  setResponseHeader(event, 'MCP-Protocol-Version', MCP_PROTOCOL_VERSION)

  const ctx = {
    store,
    env,
    actor: verified.actor,
  }

  if (Array.isArray(rawBody)) {
    const responses: JsonRpcResponse[] = []
    for (const item of rawBody) {
      const res = await handleMcpJsonRpcRequest(item, ctx)
      if (res) responses.push(res)
    }
    if (responses.length === 0) {
      setResponseStatus(event, 202)
      return ''
    }
    return responses
  }

  const response = await handleMcpJsonRpcRequest(rawBody, ctx)
  if (!response) {
    setResponseStatus(event, 202)
    return ''
  }
  return response
})
