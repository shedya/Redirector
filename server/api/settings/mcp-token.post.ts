import { defineEventHandler } from 'h3'
import { getAuthActor, getStore } from '../../utils/api-helpers'
import { generateMcpApiToken } from '../../utils/mcp-auth'

export default defineEventHandler(async (event) => {
  const store = getStore(event)
  const actor = getAuthActor(event)
  const { token, hash, preview } = await generateMcpApiToken()

  await store.setMcpToken(hash, preview, actor)

  return {
    ok: true,
    token,
    preview,
    message: '已生成新的 MCP 访问 Token，请立即复制保存（离开后将不再展示明文）。',
  }
})
