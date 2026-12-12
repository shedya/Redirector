import { createError, defineEventHandler } from 'h3'
import { getStore } from '../../utils/api-helpers'
import { listCfAccounts } from '../../utils/cf-direct-deploy'
import { getWorkerEnv } from '../../utils/cf-env'

export default defineEventHandler(async (event) => {
  const store = getStore(event)
  const env = getWorkerEnv(event)
  const settings = await store.getSystemSettings()
  const apiToken = settings.cfDeployApiToken?.trim() || env.CF_DEPLOY_API_TOKEN?.trim() || ''

  if (!apiToken) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Bad Request',
      message: '请先保存 Cloudflare API Token 后再加载账号列表。',
    })
  }

  try {
    const accounts = await listCfAccounts({ apiToken })
    return {
      ok: true,
      accounts,
    }
  }
  catch (err) {
    throw createError({
      statusCode: 502,
      statusMessage: 'Bad Gateway',
      message: err instanceof Error ? err.message : '读取 Cloudflare 账号列表失败',
    })
  }
})
