import { createError } from 'h3'
import {
  createDefaultDomainCustomPages,
  defaultWorkerNameForDomain,
  type DomainConfigRecord,
} from '../../shared/schemas/domain'
import { mergeDomainAnalytics } from '../../shared/utils/analytics'
import { buildDirectUploadSiteBundle } from '../../shared/utils/static-site-renderer'
import {
  attachWorkerCustomDomain,
  deployAssetsOnlyWorker,
  resolveCfAccountId,
  type AttachWorkerCustomDomainResult,
  type DeployAssetsOnlyWorkerResult,
} from './cf-direct-deploy'
import { parseDeployHooksEnvMap, type WorkerBindingsEnv } from './cf-env'
import type { D1ConfigStore } from './d1-store'

export type PublishMode = 'auto' | 'direct' | 'hook'

export interface PublishDomainOptions {
  store: D1ConfigStore
  env: WorkerBindingsEnv
  domain: string
  actor: string
  mode?: PublishMode
  bindDomain?: boolean
  fetcher?: typeof fetch
}

export interface PublishDomainResponse {
  ok: true
  mode: 'direct' | 'hook'
  domain: string
  workerName?: string
  hookStatus?: number
  deployResult?: DeployAssetsOnlyWorkerResult
  domainBinding?: AttachWorkerCustomDomainResult
  meta: Awaited<ReturnType<D1ConfigStore['getMeta']>>
  summary: {
    staticRedirects: number
    dynamicRedirects: number
    trackedPages: number
    enabledCards: number
    totalFiles: number
    warnings: string[]
  }
}

export async function publishDomainNow(options: PublishDomainOptions): Promise<PublishDomainResponse> {
  const { store, env, domain, actor, fetcher } = options
  const requestedMode: PublishMode = options.mode ?? 'auto'
  const bindDomain = options.bindDomain !== false
  const envHooks = parseDeployHooksEnvMap(env.DEPLOY_HOOKS_JSON)

  const [domainRecord, { data: routesFile }, cards, meta, systemSettings] = await Promise.all([
    store.getDomain(domain),
    store.getRoutes(domain),
    store.listCards(domain),
    store.getMeta(domain),
    store.getSystemSettings(),
  ])

  const nowIso = new Date().toISOString()
  const effectiveAnalytics = mergeDomainAnalytics(
    systemSettings.defaultAnalytics,
    domainRecord?.analytics,
    domainRecord?.webAnalyticsToken,
  )
  const effectiveDomainConfig: DomainConfigRecord = domainRecord ?? {
    domain,
    displayName: domain,
    workerName: '',
    cfAccountId: '',
    deployHookUrl: '',
    webAnalyticsToken: effectiveAnalytics.cloudflare.token,
    analytics: effectiveAnalytics,
    customPages: createDefaultDomainCustomPages(),
    defaultRedirectStatus: systemSettings.defaultRedirectStatus,
    homeMode: 'landing',
    homeRedirectUrl: undefined,
    homeCardSlug: undefined,
    cacheMaxAgeSeconds: systemSettings.defaultCacheMaxAgeSeconds,
    createdAt: nowIso,
    updatedAt: nowIso,
  }

  // Pre-flight validation & full static site bundle generation
  const bundle = buildDirectUploadSiteBundle({
    domainConfig: effectiveDomainConfig,
    routes: routesFile.routes,
    cards,
    globalSettings: systemSettings,
  })

  if (bundle.errors.length > 0) {
    throw createError({
      statusCode: 422,
      statusMessage: 'Unprocessable Entity',
      message: `发布前校验失败：${bundle.errors[0]!.message}`,
      data: { errors: bundle.errors },
    })
  }

  const deployToken = systemSettings.cfDeployApiToken?.trim() || env.CF_DEPLOY_API_TOKEN?.trim() || ''
  const hookUrl = domainRecord?.deployHookUrl?.trim() || envHooks[domain] || ''

  const useDirectUpload = requestedMode === 'direct'
    || (requestedMode === 'auto' && Boolean(deployToken))

  if (useDirectUpload) {
    if (!deployToken) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Bad Request',
        message: '尚未配置 Cloudflare 一键部署 API Token，请先在「系统设置」中填写后再一键发布',
      })
    }

    const workerName = effectiveDomainConfig.workerName?.trim() || defaultWorkerNameForDomain(domain)

    try {
      const resolvedAccount = await resolveCfAccountId({
        apiToken: deployToken,
        domainAccountId: effectiveDomainConfig.cfAccountId,
        globalAccountId: systemSettings.cfAccountId || env.CF_ACCOUNT_ID,
        hostname: domain,
        fetcher,
      })

      const deployResult = await deployAssetsOnlyWorker({
        apiToken: deployToken,
        accountId: resolvedAccount.accountId,
        workerName,
        files: bundle.files,
        redirectsContent: bundle.redirectsContent,
        headersContent: bundle.headersContent,
        fetcher,
      })

      // Persist auto-generated workerName back to D1 so subsequent publishes reuse the exact same Worker
      if (domainRecord && !domainRecord.workerName?.trim()) {
        await store.setDomainWorkerName(domain, workerName)
      }

      let domainBinding: AttachWorkerCustomDomainResult | undefined
      if (bindDomain) {
        domainBinding = await attachWorkerCustomDomain({
          apiToken: deployToken,
          accountId: resolvedAccount.accountId,
          workerName,
          hostname: domain,
          preloadedZone: resolvedAccount.zone,
          fetcher,
        })
      }

      const accountLabel = resolvedAccount.zone?.accountName
        ? ` · 账号: ${resolvedAccount.zone.accountName}`
        : ''
      const bindNote = domainBinding
        ? (domainBinding.status === 'bound'
            ? ` · 已绑定 ${domainBinding.hostname}`
            : ` · ${domainBinding.message}`)
        : ''

      const updatedMeta = await store.recordPublishResult(domain, {
        status: 'triggered',
        message: `一键直推成功（Worker: ${workerName}${accountLabel} · ${deployResult.totalFiles} 个静态文件，新上传 ${deployResult.uploadedFiles} 个 · Rev #${meta.revision}${bindNote}）`,
        publishedRevision: meta.revision,
        actor,
      })

      return {
        ok: true,
        mode: 'direct',
        domain,
        workerName,
        deployResult,
        domainBinding,
        meta: updatedMeta,
        summary: {
          staticRedirects: bundle.staticRedirects,
          dynamicRedirects: bundle.dynamicRedirects,
          trackedPages: bundle.trackedPagesCount,
          enabledCards: bundle.enabledCardsCount,
          totalFiles: deployResult.totalFiles,
          warnings: bundle.warnings,
        },
      }
    }
    catch (err) {
      if (err && typeof err === 'object' && 'statusCode' in err) {
        throw err
      }
      const msg = err instanceof Error ? err.message : 'Cloudflare 一键直推部署失败'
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

  // Fallback: Workers Builds Deploy Hook
  if (!hookUrl) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Bad Request',
      message: `域名 "${domain}" 尚未配置发布方式：请前往「系统设置」配置 Cloudflare 一键部署 API Token（推荐），或在「域名管理」中配置 Deploy Hook`,
    })
  }

  const hookFetcher = fetcher ?? fetch
  let hookStatus = 0
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 15_000)
    try {
      const response = await hookFetcher(hookUrl, {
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
    message: `已触发 Deploy Hook 构建（Revision #${meta.revision}，HTTP ${hookStatus}）`,
    publishedRevision: meta.revision,
    actor,
  })

  return {
    ok: true,
    mode: 'hook',
    domain,
    hookStatus,
    meta: updatedMeta,
    summary: {
      staticRedirects: bundle.staticRedirects,
      dynamicRedirects: bundle.dynamicRedirects,
      trackedPages: bundle.trackedPagesCount,
      enabledCards: bundle.enabledCardsCount,
      totalFiles: bundle.files.length,
      warnings: bundle.warnings,
    },
  }
}
