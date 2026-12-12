import { defineEventHandler } from 'h3'
import { getAuthActor, getStore } from '../../utils/api-helpers'

export default defineEventHandler(async (event) => {
  const store = getStore(event)
  const actor = getAuthActor(event)

  await store.clearMcpToken(actor)

  return {
    ok: true,
    message: '已吊销 D1 中的 MCP 访问 Token。',
  }
})
