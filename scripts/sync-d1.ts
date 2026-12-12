import { existsSync, readFileSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { CARD_JSON_PRESETS } from '../shared/json-render/card-catalog'
import { cardConfigSchema, createDefaultCardTheme, type CardConfig } from '../shared/schemas/card'
import { normalizeDomain } from '../shared/schemas/common'
import {
  createDefaultDomainCustomPages,
  domainConfigRecordSchema,
  domainCustomPagesSchema,
  toPublicDomainConfig,
  type BuildSnapshot,
  type DomainAnalytics,
  type DomainCustomPages,
  type PublicDomainConfig,
} from '../shared/schemas/domain'
import { redirectRuleSchema, type RedirectRule } from '../shared/schemas/route'
import { createDefaultSystemSettings, parseSystemSettingsJson } from '../shared/schemas/settings'
import { mergeDomainAnalytics, resolveDomainAnalytics } from '../shared/utils/analytics'
import { generateHeadersFile, generateRedirectsFile } from '../shared/utils/cloudflare-artifacts'

interface D1RestQueryResponse<T> {
  success: boolean
  errors?: Array<{ code?: number, message?: string }>
  result?: Array<{
    results?: T[]
    success?: boolean
  }>
}

function parseAnalyticsJson(raw: unknown): Partial<DomainAnalytics> | null {
  if (!raw) return null
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw)
      return parsed && typeof parsed === 'object' ? (parsed as Partial<DomainAnalytics>) : null
    }
    catch {
      return null
    }
  }
  return typeof raw === 'object' ? (raw as Partial<DomainAnalytics>) : null
}

function parseCustomPagesJson(raw: unknown): DomainCustomPages {
  if (!raw) return createDefaultDomainCustomPages()
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw)
      return domainCustomPagesSchema.parse(parsed && typeof parsed === 'object' ? parsed : {})
    }
    catch {
      return createDefaultDomainCustomPages()
    }
  }
  return domainCustomPagesSchema.parse(typeof raw === 'object' ? raw : {})
}

function resolveAnalyticsWithEnvFallbacks(
  base?: Partial<DomainAnalytics> | null,
  legacyWebAnalyticsToken?: string,
): DomainAnalytics {
  const fromBase = resolveDomainAnalytics(base, legacyWebAnalyticsToken)
  const envCfToken = process.env.CF_WEB_ANALYTICS_TOKEN?.trim() || ''
  const envPosthogKey = process.env.POSTHOG_API_KEY?.trim() || ''
  const envPosthogHost = process.env.POSTHOG_API_HOST?.trim() || ''
  const envUmamiId = process.env.UMAMI_WEBSITE_ID?.trim() || ''
  const envUmamiScript = process.env.UMAMI_SCRIPT_URL?.trim() || ''
  const envPlausibleDomain = process.env.PLAUSIBLE_DOMAIN?.trim() || ''
  const envPlausibleScript = process.env.PLAUSIBLE_SCRIPT_URL?.trim() || ''
  const envGa4Id = process.env.GA4_MEASUREMENT_ID?.trim() || ''
  const envCustomBeaconUrl = process.env.CUSTOM_BEACON_URL?.trim() || ''

  return resolveDomainAnalytics({
    cloudflare: {
      token: fromBase.cloudflare.token || envCfToken,
    },
    posthog: {
      apiKey: fromBase.posthog.apiKey || envPosthogKey,
      apiHost: fromBase.posthog.apiKey
        ? fromBase.posthog.apiHost
        : (envPosthogHost || fromBase.posthog.apiHost),
    },
    umami: {
      websiteId: fromBase.umami.websiteId || envUmamiId,
      scriptUrl: fromBase.umami.websiteId
        ? fromBase.umami.scriptUrl
        : (envUmamiScript || fromBase.umami.scriptUrl),
    },
    plausible: {
      domain: fromBase.plausible.domain || envPlausibleDomain,
      scriptUrl: fromBase.plausible.domain
        ? fromBase.plausible.scriptUrl
        : (envPlausibleScript || fromBase.plausible.scriptUrl),
    },
    ga4: {
      measurementId: fromBase.ga4.measurementId || envGa4Id,
    },
    customBeacon: {
      endpointUrl: fromBase.customBeacon.endpointUrl || envCustomBeaconUrl,
    },
  })
}

function createDefaultDomainConfig(domain: string, fallbackAnalyticsToken = ''): PublicDomainConfig {
  const now = new Date().toISOString()
  const analytics = resolveAnalyticsWithEnvFallbacks(null, fallbackAnalyticsToken)
  return {
    domain,
    displayName: domain,
    workerName: process.env.WORKER_NAME?.trim() || '',
    cfAccountId: '',
    webAnalyticsToken: analytics.cloudflare.token,
    analytics,
    customPages: createDefaultDomainCustomPages(),
    defaultRedirectStatus: 302,
    homeMode: 'landing',
    cacheMaxAgeSeconds: 60,
    createdAt: now,
    updatedAt: now,
    hasDeployHook: false,
  }
}

function createDemoSnapshot(domain: string): BuildSnapshot {
  const now = new Date().toISOString()
  return {
    generatedAt: now,
    source: 'seed',
    domain,
    domainConfig: {
      ...createDefaultDomainConfig(domain, process.env.CF_WEB_ANALYTICS_TOKEN?.trim() || ''),
      displayName: 'Redirector Demo',
      homeMode: 'card',
      homeCardSlug: 'links',
    },
    routes: [
      {
        id: 'demo-gh',
        source: '/gh',
        target: 'https://github.com/shedya/Redirector',
        status: 302,
        enabled: true,
        trackClicks: true,
        note: 'GitHub 仓库短链（已开启浏览器统计页，curl 原生 302）',
        tags: ['social', 'dev'],
        expiresAt: null,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'demo-cf',
        source: '/cf',
        target: 'https://developers.cloudflare.com/workers/static-assets/',
        status: 302,
        enabled: true,
        trackClicks: false,
        note: 'Cloudflare Workers Static Assets 文档',
        tags: ['docs'],
        expiresAt: null,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'demo-go',
        source: '/go/*',
        target: 'https://github.com/:splat',
        status: 302,
        enabled: true,
        trackClicks: false,
        note: '动态通配符示例',
        tags: ['dynamic'],
        expiresAt: null,
        createdAt: now,
        updatedAt: now,
      },
    ],
    cards: [
      {
        version: 1,
        slug: 'links',
        enabled: true,
        renderMode: 'standard',
        title: 'Redirector Studio',
        subtitle: `@${domain}`,
        bio: '基于 Cloudflare Workers 静态边缘网络与 D1 驱动的极速短链与社媒聚合名片。',
        badge: 'Official',
        theme: createDefaultCardTheme('glass'),
        socials: [
          { platform: 'github', url: 'https://github.com/shedya/Redirector', label: 'GitHub' },
          { platform: 'x', url: 'https://x.com', label: 'X' },
          { platform: 'website', url: `https://${domain}`, label: 'Website' },
        ],
        links: [
          {
            id: 'lnk-repo',
            title: '查看开源仓库',
            subtitle: 'Nuxt 4 + Cloudflare Workers Static Assets + D1',
            url: 'https://github.com/shedya/Redirector',
            icon: 'i-simple-icons-github',
            brandLogo: '',
            actionText: '',
            badge: 'NEW',
            highlight: true,
            enabled: true,
          },
          {
            id: 'lnk-docs',
            title: 'Cloudflare Workers 静态资产文档',
            subtitle: '零冷启动边缘分发、_redirects 与 Zero Trust',
            url: 'https://developers.cloudflare.com/workers/static-assets/',
            icon: 'i-lucide-book-open',
            brandLogo: '',
            actionText: '',
            badge: '',
            highlight: false,
            enabled: true,
          },
          {
            id: 'lnk-short',
            title: '体验原生边缘跳转 (/gh)',
            subtitle: '由 Cloudflare 边缘节点直接返回 302',
            url: '/gh',
            icon: 'i-lucide-sparkles',
            brandLogo: '',
            actionText: '',
            badge: '302',
            highlight: false,
            enabled: true,
          },
        ],
        seo: {
          metaTitle: `Redirector Studio · ${domain}`,
          metaDescription: '极速边缘短链与社媒聚合卡片页',
          noindex: false,
        },
        analytics: {
          enableWebAnalytics: true,
        },
        footerText: `Powered by ${domain}`,
        createdAt: now,
        updatedAt: now,
      },
      {
        version: 1,
        slug: 'bento',
        enabled: true,
        renderMode: 'json-render',
        title: 'Redirector Bento',
        subtitle: `@${domain}`,
        bio: '由 @json-render/vue 受控 Catalog 驱动的 Bento 自由布局示例，构建时纯静态预渲染。',
        badge: 'json-render',
        theme: createDefaultCardTheme('midnight'),
        socials: [],
        links: [],
        jsonSpec: CARD_JSON_PRESETS[0]!.build({
          title: 'Redirector Bento',
          subtitle: `@${domain}`,
          domain,
        }),
        seo: {
          metaTitle: `Redirector Bento · ${domain}`,
          metaDescription: '基于 json-render 与 Nuxt SSG 静态预渲染的零额度 Bento 聚合卡片页',
          noindex: false,
        },
        analytics: {
          enableWebAnalytics: true,
        },
        footerText: `Powered by ${domain}`,
        createdAt: now,
        updatedAt: now,
      },
    ],
  }
}

export async function queryD1Rest<T>(
  params: {
    accountId: string
    databaseId: string
    apiToken: string
    sql: string
    sqlParams?: unknown[]
    fetcher?: typeof fetch
  },
): Promise<T[]> {
  const fetcher = params.fetcher ?? fetch
  const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(params.accountId)}/d1/database/${encodeURIComponent(params.databaseId)}/query`

  const res = await fetcher(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.apiToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      sql: params.sql,
      params: params.sqlParams ?? [],
    }),
  })

  const payload = await res.json().catch(() => null) as D1RestQueryResponse<T> | null
  const errMsg = payload?.errors?.map(e => e.message).filter(Boolean).join('; ') || `HTTP ${res.status}`

  // Gracefully treat uninitialized fresh D1 database ("no such table") as empty bootstrap data
  if (!res.ok || !payload?.success) {
    if (/no such table/i.test(errMsg)) {
      return []
    }
    throw new Error(`Cloudflare D1 REST query failed: ${errMsg}`)
  }

  return payload.result?.[0]?.results ?? []
}

const PLACEHOLDER_DATABASE_ID = '00000000-0000-0000-0000-000000000000'

function stripJsonComments(raw: string): string {
  let out = ''
  let inString = false
  let escaped = false
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i]!
    const next = raw[i + 1]
    if (inString) {
      out += ch
      if (escaped) {
        escaped = false
      }
      else if (ch === '\\') {
        escaped = true
      }
      else if (ch === '"') {
        inString = false
      }
      continue
    }
    if (ch === '"') {
      inString = true
      out += ch
      continue
    }
    if (ch === '/' && next === '/') {
      while (i < raw.length && raw[i] !== '\n') i++
      out += '\n'
      continue
    }
    if (ch === '/' && next === '*') {
      i += 2
      while (i < raw.length && !(raw[i] === '*' && raw[i + 1] === '/')) i++
      i++
      continue
    }
    out += ch
  }
  return out
}

export function readWranglerD1Config(cwd = process.cwd()): {
  databaseId: string
  databaseName: string
} {
  const wranglerPath = resolve(cwd, 'wrangler.jsonc')
  if (!existsSync(wranglerPath)) {
    return { databaseId: '', databaseName: 'redirector-db' }
  }
  try {
    const cleaned = stripJsonComments(readFileSync(wranglerPath, 'utf8')).replace(/,\s*([}\]])/g, '$1')
    const parsed = JSON.parse(cleaned) as {
      d1_databases?: Array<{ database_id?: string, database_name?: string }>
    }
    const first = parsed.d1_databases?.[0]
    const rawId = first?.database_id?.trim() || ''
    const databaseId = rawId && rawId !== PLACEHOLDER_DATABASE_ID ? rawId : ''
    const databaseName = first?.database_name?.trim() || 'redirector-db'
    return { databaseId, databaseName }
  }
  catch {
    return { databaseId: '', databaseName: 'redirector-db' }
  }
}

export async function resolveD1RestCredentials(params: {
  env?: Record<string, string | undefined>
  cwd?: string
  fetcher?: typeof fetch
} = {}): Promise<{
  accountId: string
  databaseId: string
  databaseName: string
  apiToken: string
}> {
  const env = params.env ?? process.env
  const fetcher = params.fetcher ?? fetch
  const wranglerD1 = readWranglerD1Config(params.cwd)
  const initialDatabaseName = env.CF_D1_DATABASE_NAME?.trim() || wranglerD1.databaseName || 'redirector-db'
  const apiToken = env.CF_API_TOKEN?.trim() || env.CLOUDFLARE_API_TOKEN?.trim() || ''
  if (!apiToken) {
    return {
      accountId: '',
      databaseId: env.CF_D1_DATABASE_ID?.trim() || wranglerD1.databaseId,
      databaseName: initialDatabaseName,
      apiToken: '',
    }
  }

  let accountId = env.CF_ACCOUNT_ID?.trim() || env.CLOUDFLARE_ACCOUNT_ID?.trim() || ''
  let databaseId = env.CF_D1_DATABASE_ID?.trim() || wranglerD1.databaseId
  let databaseName = initialDatabaseName

  if (!accountId) {
    const res = await fetcher('https://api.cloudflare.com/client/v4/accounts?per_page=5', {
      headers: { Authorization: `Bearer ${apiToken}` },
    })
    const body = await res.json().catch(() => null) as {
      success?: boolean
      result?: Array<{ id?: string, name?: string }>
    } | null
    const accounts = body?.success && Array.isArray(body.result) ? body.result.filter(a => a.id) : []
    if (accounts.length === 1 && accounts[0]?.id) {
      accountId = accounts[0].id
      console.log(`[sync-d1] Auto-discovered CF_ACCOUNT_ID (${accountId}) from API token.`)
    }
    else if (accounts.length > 1) {
      throw new Error(
        `API Token 可访问多个 Cloudflare 账号（${accounts.length} 个），请在构建环境变量显式指定 CF_ACCOUNT_ID。`,
      )
    }
  }

  if (accountId && !databaseId) {
    const res = await fetcher(
      `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/d1/database?name=${encodeURIComponent(databaseName)}`,
      { headers: { Authorization: `Bearer ${apiToken}` } },
    )
    const body = await res.json().catch(() => null) as {
      success?: boolean
      result?: Array<{ uuid?: string, name?: string }>
    } | null
    const dbs = body?.success && Array.isArray(body.result) ? body.result : []
    const matched = dbs.find(d => d.name === databaseName && d.uuid) ?? (dbs.length === 1 ? dbs[0] : undefined)
    if (matched?.uuid) {
      databaseId = matched.uuid
      if (matched.name) databaseName = matched.name
      console.log(`[sync-d1] Auto-discovered D1 database "${databaseName}" (${databaseId}).`)
    }
  }

  return { accountId, databaseId, databaseName, apiToken }
}

interface ResolvedD1BuildMeta {
  accountId: string
  databaseId: string
  databaseName: string
}

async function fetchSnapshotFromD1(domain: string): Promise<{
  snapshot: BuildSnapshot
  d1Meta: ResolvedD1BuildMeta
}> {
  const { accountId, databaseId, databaseName, apiToken } = await resolveD1RestCredentials()
  const d1Meta: ResolvedD1BuildMeta = { accountId, databaseId, databaseName }

  if (!accountId || !databaseId || !apiToken) {
    if (process.env.USE_DEMO_SEED === 'true') {
      console.log(`[sync-d1] D1 REST credentials not set; using USE_DEMO_SEED=true demo snapshot for "${domain}".`)
      return { snapshot: createDemoSnapshot(domain), d1Meta }
    }
    console.log(`[sync-d1] D1 REST credentials not set; writing empty bootstrap snapshot for "${domain}".`)
    return {
      snapshot: {
        generatedAt: new Date().toISOString(),
        source: 'empty',
        domain,
        domainConfig: createDefaultDomainConfig(domain, process.env.CF_WEB_ANALYTICS_TOKEN?.trim() || ''),
        routes: [],
        cards: [],
      },
      d1Meta,
    }
  }

  console.log(`[sync-d1] Querying D1 database "${databaseId}" for domain "${domain}"...`)

  const [domainRows, routeRows, cardRows, settingsRows] = await Promise.all([
    queryD1Rest<Record<string, unknown>>({
      accountId,
      databaseId,
      apiToken,
      sql: 'SELECT * FROM domains WHERE domain = ? LIMIT 1',
      sqlParams: [domain],
    }),
    queryD1Rest<Record<string, unknown>>({
      accountId,
      databaseId,
      apiToken,
      sql: 'SELECT * FROM routes WHERE domain = ? ORDER BY sort_order ASC, created_at ASC',
      sqlParams: [domain],
    }),
    queryD1Rest<Record<string, unknown>>({
      accountId,
      databaseId,
      apiToken,
      sql: 'SELECT * FROM cards WHERE domain = ? ORDER BY slug ASC',
      sqlParams: [domain],
    }),
    queryD1Rest<Record<string, unknown>>({
      accountId,
      databaseId,
      apiToken,
      sql: 'SELECT config_json, updated_at, updated_by FROM system_settings WHERE id = 1 LIMIT 1',
      sqlParams: [],
    }),
  ])

  const firstSettings = settingsRows[0]
  const systemSettings = firstSettings
    ? parseSystemSettingsJson(
        typeof firstSettings.config_json === 'string' ? firstSettings.config_json : null,
        {
          updatedAt: typeof firstSettings.updated_at === 'string' ? firstSettings.updated_at : null,
          updatedBy: typeof firstSettings.updated_by === 'string' ? firstSettings.updated_by : null,
        },
      )
    : createDefaultSystemSettings()

  let domainConfig = createDefaultDomainConfig(domain, process.env.CF_WEB_ANALYTICS_TOKEN?.trim() || '')
  domainConfig = {
    ...domainConfig,
    defaultRedirectStatus: systemSettings.defaultRedirectStatus,
    cacheMaxAgeSeconds: systemSettings.defaultCacheMaxAgeSeconds,
    analytics: resolveAnalyticsWithEnvFallbacks(systemSettings.defaultAnalytics, domainConfig.webAnalyticsToken),
  }
  domainConfig.webAnalyticsToken = domainConfig.analytics.cloudflare.token

  const firstDomain = domainRows[0]
  if (firstDomain) {
    const mergedAnalytics = mergeDomainAnalytics(
      systemSettings.defaultAnalytics,
      parseAnalyticsJson(firstDomain.analytics_json),
      typeof firstDomain.web_analytics_token === 'string' ? firstDomain.web_analytics_token : '',
    )
    const resolvedAnalytics = resolveAnalyticsWithEnvFallbacks(
      mergedAnalytics,
      mergedAnalytics.cloudflare.token,
    )
    const record = domainConfigRecordSchema.parse({
      domain: firstDomain.domain,
      displayName: firstDomain.display_name,
      workerName: firstDomain.worker_name ?? '',
      cfAccountId: firstDomain.cf_account_id ?? '',
      deployHookUrl: firstDomain.deploy_hook_url ?? '',
      webAnalyticsToken: resolvedAnalytics.cloudflare.token,
      analytics: resolvedAnalytics,
      customPages: parseCustomPagesJson(firstDomain.custom_pages_json),
      defaultRedirectStatus: Number(firstDomain.default_redirect_status),
      homeMode: firstDomain.home_mode,
      homeRedirectUrl: firstDomain.home_redirect_url ?? undefined,
      homeCardSlug: firstDomain.home_card_slug ?? undefined,
      cacheMaxAgeSeconds: Number(firstDomain.cache_max_age_seconds),
      createdAt: firstDomain.created_at,
      updatedAt: firstDomain.updated_at,
    })
    domainConfig = toPublicDomainConfig(record)
  }

  const routes: RedirectRule[] = routeRows.map((row) => {
    let tags: string[] = []
    if (typeof row.tags_json === 'string') {
      try {
        const parsed = JSON.parse(row.tags_json)
        if (Array.isArray(parsed)) tags = parsed.filter((t): t is string => typeof t === 'string')
      }
      catch {
        tags = []
      }
    }
    return redirectRuleSchema.parse({
      id: row.id,
      source: row.source,
      target: row.target,
      status: Number(row.status),
      enabled: Boolean(row.enabled),
      trackClicks: Boolean(row.track_clicks),
      note: row.note ?? '',
      tags,
      expiresAt: row.expires_at ?? null,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    })
  })

  const cards: CardConfig[] = cardRows.map((row) => {
    const rawJson = typeof row.config_json === 'string' ? JSON.parse(row.config_json) : row.config_json
    return cardConfigSchema.parse(rawJson)
  })

  return {
    snapshot: {
      generatedAt: new Date().toISOString(),
      source: 'd1',
      domain,
      domainConfig,
      routes,
      cards,
    },
    d1Meta,
  }
}

async function main() {
  const domain = normalizeDomain(process.env.SITE_DOMAIN || 'example.com') || 'example.com'
  const { snapshot, d1Meta } = await fetchSnapshotFromD1(domain)

  const enabledCardSlugs = snapshot.cards.filter(c => c.enabled).map(c => c.slug)
  const redirectsCheck = generateRedirectsFile(snapshot.routes, {
    domain,
    cardSlugs: enabledCardSlugs,
    homeMode: snapshot.domainConfig.homeMode,
    homeRedirectUrl: snapshot.domainConfig.homeRedirectUrl,
    homeRedirectStatus: snapshot.domainConfig.defaultRedirectStatus,
    webAnalyticsToken: snapshot.domainConfig.webAnalyticsToken,
    analytics: snapshot.domainConfig.analytics,
  })
  if (redirectsCheck.errors.length > 0) {
    console.error('[sync-d1] Redirects validation failed:')
    for (const err of redirectsCheck.errors) {
      console.error(`  - ${err.message}`)
    }
    process.exit(1)
  }

  const headersCheck = generateHeadersFile({
    domain,
    cacheMaxAgeSeconds: snapshot.domainConfig.cacheMaxAgeSeconds,
    enableAdmin: process.env.ENABLE_ADMIN !== 'false',
  })
  if (headersCheck.errors.length > 0) {
    console.error('[sync-d1] Headers validation failed:', headersCheck.errors)
    process.exit(1)
  }

  const outDir = resolve(process.cwd(), '.build-data')
  await mkdir(outDir, { recursive: true })
  const outPath = resolve(outDir, 'snapshot.json')
  await writeFile(outPath, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8')
  await writeFile(resolve(outDir, 'd1-meta.json'), `${JSON.stringify(d1Meta, null, 2)}\n`, 'utf8')

  console.log(
    `[sync-d1] Wrote ${outPath} (source=${snapshot.source}, domain=${domain}, `
    + `staticRedirects=${redirectsCheck.staticCount}, dynamicRedirects=${redirectsCheck.dynamicCount}, `
    + `trackedPages=${redirectsCheck.trackedRoutes.length}, `
    + `cards=${enabledCardSlugs.length}/${snapshot.cards.length})`,
  )
  for (const warning of redirectsCheck.warnings) {
    console.warn(`[sync-d1] Warning: ${warning}`)
  }
}

const isMainModule = process.argv[1] && resolve(process.argv[1]).endsWith('sync-d1.ts')
if (isMainModule) {
  main().catch((err) => {
    console.error('[sync-d1] Fatal error:', err)
    process.exit(1)
  })
}
