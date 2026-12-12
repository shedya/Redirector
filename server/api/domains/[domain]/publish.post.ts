import { createError, defineEventHandler } from 'h3'
import { getAuthActor, getStore, getValidatedDomainParam } from '../../../utils/api-helpers'
import { getWorkerEnv, parseDeployHooksEnvMap } from '../../../utils/cf-env'
import { mergeDomainAnalytics } from '../../../../shared/utils/analytics'
import {
  generateHeadersFile,
  generateRedirectsFile,
} from '../../../../shared/utils/cloudflare-artifacts'

export default defineEventHandler(async (event) => {
  const domain = getValidatedDomainParam(event)
  const store = getStore(event)
  const actor = getAuthActor(event)
  const env = getWorkerEnv(event)
  const envHooks = parseDeployHooksEnvMap(env.DEPLOY_HOOKS_JSON)

  const [domainRecord, { data: routesFile }, cards, meta, systemSettings] = await Promise.all([
    store.getDomain(domain),
    store.getRoutes(domain),
    store.listCards(domain),
    store.getMeta(domain),
    store.getSystemSettings(),
  ])

  const effectiveAnalytics = mergeDomainAnalytics(
    systemSettings.defaultAnalytics,
    domainRecord?.analytics,
    domainRecord?.webAnalyticsToken,
  )

  // Pre-flight validation before invoking Cloudflare Workers Builds Deploy Hook
  const redirects = generateRedirectsFile(routesFile.routes, {
    domain,
    cardSlugs: cards.filter(c => c.enabled).map(c => c.slug),
    homeMode: domainRecord?.homeMode,
    homeRedirectUrl: domainRecord?.homeRedirectUrl,
    homeRedirectStatus: domainRecord?.defaultRedirectStatus ?? systemSettings.defaultRedirectStatus,
    webAnalyticsToken: effectiveAnalytics.cloudflare.token,
    analytics: effectiveAnalytics,
  })

  if (redirects.errors.length > 0) {
    throw createError({
      statusCode: 422,
      statusMessage: 'Unprocessable Entity',
      message: `发布前校验失败：${redirects.errors[0]!.message}`,
      data: { errors: redirects.errors },
    })
  }

  const headers = generateHeadersFile({
    domain,
    cacheMaxAgeSeconds: domainRecord?.cacheMaxAgeSeconds ?? systemSettings.defaultCacheMaxAgeSeconds,
  })
  if (headers.errors.length > 0) {
    throw createError({
      statusCode: 422,
      statusMessage: 'Unprocessable Entity',
      message: `发布前 _headers 校验失败：${headers.errors[0]}`,
    })
  }

  const hookUrl = domainRecord?.deployHookUrl?.trim() || envHooks[domain]
  if (!hookUrl) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Bad Request',
      message: `域名 "${domain}" 尚未配置 Workers Builds Deploy Hook，请先在「域名管理」中配置后再发布`,
    })
  }

  let hookStatus = 0
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 15_000)
    try {
      const response = await fetch(hookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'Redirector-Admin/1.0',
        },
        body: JSON.stringify({
          domain,
          revision: meta.revision,
          triggeredBy: actor,
          triggeredAt: new Date().toISOString(),
        }),
        signal: controller.signal,
      })
      hookStatus = response.status
      if (!response.ok) {
        const text = await response.text().catch(() => '')
        const msg = `Deploy Hook 返回 HTTP ${response.status}${text ? `: ${text.slice(0, 160)}` : ''}`
        await store.recordPublishResult(domain, {
          status: 'failed',
          message: msg,
          actor,
        })
        throw createError({
          statusCode: 502,
          statusMessage: 'Bad Gateway',
          message: msg,
        })
      }
    }
    finally {
      clearTimeout(timer)
    }
  }
  catch (err) {
    if (err && typeof err === 'object' && 'statusCode' in err) {
      throw err
    }
    const msg = err instanceof Error ? `触发 Deploy Hook 失败: ${err.message}` : '触发 Deploy Hook 失败'
    await store.recordPublishResult(domain, {
      status: 'failed',
      message: msg,
      actor,
    })
    throw createError({ statusCode: 502, statusMessage: 'Bad Gateway', message: msg })
  }

  const updatedMeta = await store.recordPublishResult(domain, {
    status: 'triggered',
    message: `已触发构建（Revision #${meta.revision}，HTTP ${hookStatus}）`,
    publishedRevision: meta.revision,
    actor,
  })

  return {
    ok: true,
    domain,
    hookStatus,
    meta: updatedMeta,
    summary: {
      staticRedirects: redirects.staticCount,
      dynamicRedirects: redirects.dynamicCount,
      enabledCards: cards.filter(c => c.enabled).length,
      warnings: redirects.warnings,
    },
  }
})
