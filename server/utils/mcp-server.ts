import {
  autoFixAndValidateCardJsonSpec,
  CARD_JSON_PRESETS,
  getCardCatalogPrompt,
} from '../../shared/json-render/card-catalog'
import { cardInputSchema } from '../../shared/schemas/card'
import {
  normalizeDomain,
  normalizeRouteSource,
} from '../../shared/schemas/common'
import { generateRandomSlug } from '../../shared/utils/random-slug'
import {
  createDefaultDomainCustomPages,
  domainConfigInputSchema,
  toPublicDomainConfig,
} from '../../shared/schemas/domain'
import { redirectRuleInputSchema } from '../../shared/schemas/route'
import { mergeDomainAnalytics } from '../../shared/utils/analytics'
import { buildDirectUploadSiteBundle } from '../../shared/utils/static-site-renderer'
import { parseDeployHooksEnvMap, type WorkerBindingsEnv } from './cf-env'
import type { D1ConfigStore } from './d1-store'
import { publishDomainNow } from './publish-domain'

export const MCP_PROTOCOL_VERSION = '2025-03-26'

export interface JsonRpcRequest {
  jsonrpc: '2.0'
  id?: string | number | null
  method: string
  params?: Record<string, unknown>
}

export interface JsonRpcResponse {
  jsonrpc: '2.0'
  id: string | number | null
  result?: unknown
  error?: {
    code: number
    message: string
    data?: unknown
  }
}

export interface McpToolDefinition {
  name: string
  description: string
  inputSchema: Record<string, unknown>
  annotations?: {
    readOnlyHint?: boolean
    destructiveHint?: boolean
    idempotentHint?: boolean
  }
}

export const REDIRECTOR_MCP_TOOLS: McpToolDefinition[] = [
  {
    name: 'list_domains',
    description: '列出所有已登记域名、首页模式、短链/卡片数量、未发布草稿状态及发布能力（一键直推 / Deploy Hook）。',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'upsert_domain',
    description: '新增或更新域名站点配置，支持设置首页模式（landing / redirect / card / blank / 404）、落地页与 404 自定义文案（customPages）、Worker 名称、默认跳转状态码与缓存时长。',
    inputSchema: {
      type: 'object',
      required: ['domain'],
      properties: {
        domain: { type: 'string', description: '域名，例如 btw.cx' },
        displayName: { type: 'string', description: '站点显示名称（留空则沿用现有值或域名）' },
        workerName: { type: 'string', description: '目标 Cloudflare Worker 名称（可选，留空自动生成 redirector-<domain>）' },
        homeMode: { type: 'string', enum: ['landing', 'redirect', 'card', 'blank', '404'], description: '根路径 "/" 展示模式' },
        homeRedirectUrl: { type: 'string', description: '当 homeMode=redirect 时的跳转目标 URL' },
        homeCardSlug: { type: 'string', description: '当 homeMode=card 时展示的卡片 slug' },
        defaultRedirectStatus: { type: 'integer', enum: [301, 302, 307, 308], description: '默认重定向状态码' },
        cacheMaxAgeSeconds: { type: 'integer', minimum: 0, maximum: 86400, description: '静态页面浏览器缓存秒数' },
        customPages: {
          type: 'object',
          description: '自定义落地页与 404 页面文案',
          properties: {
            landingTitle: { type: 'string', description: '落地页主标题（留空默认用站点名）' },
            landingDescription: { type: 'string', description: '落地页副标题/描述' },
            notFoundTitle: { type: 'string', description: '404 页面主标题' },
            notFoundDescription: { type: 'string', description: '404 页面说明文案' },
            notFoundShowHomeLink: { type: 'boolean', description: '404 页面是否显示返回首页按钮' },
          },
        },
      },
    },
  },
  {
    name: 'delete_domain',
    description: '删除已登记域名及其全部短链与卡片记录（不可恢复，必须显式传 confirm=true）。',
    inputSchema: {
      type: 'object',
      required: ['domain', 'confirm'],
      properties: {
        domain: { type: 'string', description: '要删除的域名' },
        confirm: { type: 'boolean', description: '必须为 true 才会执行删除' },
      },
    },
    annotations: { destructiveHint: true },
  },
  {
    name: 'list_routes',
    description: '获取指定域名的全部短链跳转规则列表与版本号。',
    inputSchema: {
      type: 'object',
      required: ['domain'],
      properties: {
        domain: { type: 'string', description: '域名，例如 btw.cx' },
      },
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'upsert_route',
    description: '新增或更新单条短链规则。支持自定义路径或 randomSlug=true 自动生成无冲突短码，支持 301/302/307/308 状态码与浏览器统计开关 trackClicks。',
    inputSchema: {
      type: 'object',
      required: ['domain', 'target'],
      properties: {
        domain: { type: 'string', description: '所属域名，例如 btw.cx' },
        id: { type: 'string', description: '更新现有规则时传入规则 ID（也可仅凭 source 匹配更新）' },
        source: { type: 'string', description: '短链路径，如 /gh 或 /go/*（若 randomSlug=true 可留空）' },
        randomSlug: { type: 'boolean', description: '为 true 时自动生成不与现有短链/卡片冲突的随机短码' },
        randomLength: { type: 'integer', minimum: 4, maximum: 12, description: '随机短码长度，默认 6' },
        target: { type: 'string', description: '目标 URL（https://、http:// 或站内 /slug）' },
        status: { type: 'integer', enum: [301, 302, 307, 308], description: 'HTTP 重定向状态码（默认沿用域名默认状态码）' },
        enabled: { type: 'boolean', description: '是否启用（默认 true）' },
        trackClicks: { type: 'boolean', description: '是否开启浏览器点击统计页（默认 false；curl 依然原生跳转）' },
        note: { type: 'string', description: '备注' },
        tags: { type: 'array', items: { type: 'string' }, description: '标签列表' },
        expiresAt: { type: ['string', 'null'], description: '可选 ISO 过期时间，null 表示不过期' },
      },
    },
  },
  {
    name: 'delete_route',
    description: '按规则 ID 或源路径 source 删除指定域名下的一条短链。',
    inputSchema: {
      type: 'object',
      required: ['domain'],
      properties: {
        domain: { type: 'string', description: '所属域名' },
        id: { type: 'string', description: '短链 ID' },
        source: { type: 'string', description: '短链源路径，如 /gh' },
      },
    },
    annotations: { destructiveHint: true },
  },
  {
    name: 'list_cards',
    description: '列出指定域名的全部聚合卡片（Bio-link / Bento 页面）摘要。',
    inputSchema: {
      type: 'object',
      required: ['domain'],
      properties: {
        domain: { type: 'string', description: '域名，例如 btw.cx' },
      },
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'get_card',
    description: '读取某张聚合卡片的完整 JSON 配置（包含 links、socials、theme 与 json-render 的 jsonSpec）。',
    inputSchema: {
      type: 'object',
      required: ['domain', 'slug'],
      properties: {
        domain: { type: 'string', description: '所属域名' },
        slug: { type: 'string', description: '卡片路径 slug，例如 links 或 bento' },
      },
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'upsert_card',
    description: '创建或更新一张聚合卡片页。支持 standard（表单链接）与 json-render（自由 Bento 布局）两种渲染模式；json-render 会自动校验组件 Catalog 与 URL 安全性。',
    inputSchema: {
      type: 'object',
      required: ['domain', 'card'],
      properties: {
        domain: { type: 'string', description: '所属域名' },
        originalSlug: { type: 'string', description: '重命名卡片 slug 时传入原 slug' },
        card: {
          type: 'object',
          description: 'CardInput 对象（需包含 slug、title；renderMode=json-render 时需提供合法的 jsonSpec）',
          required: ['slug', 'title'],
          properties: {
            slug: { type: 'string' },
            title: { type: 'string' },
            enabled: { type: 'boolean' },
            renderMode: { type: 'string', enum: ['standard', 'json-render'] },
            subtitle: { type: 'string' },
            bio: { type: 'string' },
            avatarUrl: { type: 'string' },
            badge: { type: 'string' },
            audioPreview: {
              type: 'object',
              description: '封面内置音频试听播放器（Smart Link 模式）：{ url, artist?, title? }',
            },
            theme: {
              type: 'object',
              description: '外观主题：preset, accentColor, buttonStyle, layout (centered/compact/smartlink), backgroundType (preset/cover-blur/solid/gradient/image), backgroundColor, backgroundGradient, backgroundImageUrl, backgroundOverlayOpacity (0-90), backgroundBlur (0-24), backgroundPattern (none/dots/grid/mesh), surfaceStyle (default/solid/glass/outline/frameless), cardMaxWidth (sm/md/lg/xl), cardRadius (sm/md/lg/xl), shadow (none/sm/md/lg), bannerImageUrl, bannerHeight (sm/md/lg), avatarShape (circle/rounded/square), fontFamily (sans/serif/mono), textAlign (center/left), buttonHoverEffect (lift/scale/glow/none), customCss',
            },
            socials: { type: 'array' },
            links: {
              type: 'array',
              description: '链接列表项：{ id, title, url, subtitle?, icon?, brandLogo? (apple-music/itunes-store/spotify/youtube/youtube-music/tidal/amazon-music/deezer/soundcloud/netease-music/qq-music/bilibili/listen/newsletter), logoUrl?, actionText?, badge?, highlight?, enabled? }',
            },
            jsonSpec: { type: 'object', description: '@json-render/vue 的 { root, elements } 规范对象' },
            i18n: {
              type: 'object',
              description: '公开页多语言配置（0 Worker 额度，支持 zh-CN/zh-TW/en/ja/ko）：{ autoDetect?, defaultLocale?, showLanguageSwitcher?, translations?: { [locale]: { title?, subtitle?, bio?, badge?, footerText?, links?: { [linkId]: { title?, subtitle?, badge?, actionText? } } } } }',
            },
            seo: { type: 'object' },
            analytics: { type: 'object' },
            footerText: { type: 'string' },
          },
        },
      },
    },
  },
  {
    name: 'delete_card',
    description: '删除指定域名下的一张聚合卡片。',
    inputSchema: {
      type: 'object',
      required: ['domain', 'slug'],
      properties: {
        domain: { type: 'string', description: '所属域名' },
        slug: { type: 'string', description: '卡片 slug' },
      },
    },
    annotations: { destructiveHint: true },
  },
  {
    name: 'get_card_json_guide',
    description: '获取 Redirector 聚合卡片的 @json-render/vue 完整组件 Catalog、约束规则和内置 Bento 预设模板，方便 AI 一次性生成合法 jsonSpec。',
    inputSchema: {
      type: 'object',
      properties: {
        includePresets: { type: 'boolean', description: '是否同时返回内置预设模板 JSON（默认 false）' },
      },
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'preview_artifacts',
    description: '预览指定域名将生成的 Cloudflare _redirects、_headers、静态文件清单及校验警告/错误。',
    inputSchema: {
      type: 'object',
      required: ['domain'],
      properties: {
        domain: { type: 'string', description: '域名，例如 btw.cx' },
      },
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'publish_domain',
    description: '立即部署指定域名到 Cloudflare 边缘网络（已配置 CF Deploy API Token 时走 2 秒纯静态 Assets-Only 直推并自动绑定自定义域名，0 公开 Worker 额度；否则回退 Deploy Hook）。',
    inputSchema: {
      type: 'object',
      required: ['domain'],
      properties: {
        domain: { type: 'string', description: '要发布的域名，例如 btw.cx' },
        mode: { type: 'string', enum: ['auto', 'direct', 'hook'], description: '发布模式，默认 auto' },
        bindDomain: { type: 'boolean', description: '直推模式下是否尝试自动绑定自定义域名（默认 true）' },
      },
    },
  },
]

function okToolResult(data: unknown) {
  return {
    content: [
      {
        type: 'text',
        text: typeof data === 'string' ? data : JSON.stringify(data, null, 2),
      },
    ],
  }
}

function errorToolResult(message: string) {
  return {
    isError: true,
    content: [
      {
        type: 'text',
        text: message,
      },
    ],
  }
}

function getStringArg(args: Record<string, unknown>, key: string): string {
  const val = args[key]
  return typeof val === 'string' ? val.trim() : ''
}

export interface HandleMcpContext {
  store: D1ConfigStore
  env: WorkerBindingsEnv
  actor: string
  fetcher?: typeof fetch
}

async function executeMcpTool(
  name: string,
  rawArgs: Record<string, unknown>,
  ctx: HandleMcpContext,
) {
  const { store, env, actor, fetcher } = ctx
  const args = rawArgs ?? {}

  switch (name) {
    case 'list_domains': {
      const [domains, settings] = await Promise.all([
        store.listDomains(),
        store.getSystemSettings(),
      ])
      const envHooks = parseDeployHooksEnvMap(env.DEPLOY_HOOKS_JSON)
      const hasDirectDeploy = Boolean(
        settings.cfDeployApiToken?.trim() || env.CF_DEPLOY_API_TOKEN?.trim(),
      )
      const items = await Promise.all(
        domains.map(async (item) => {
          const meta = await store.getMeta(item.domain)
          const pub = toPublicDomainConfig(item, Boolean(envHooks[item.domain]))
          return {
            ...pub,
            meta,
            hasUnpublishedChanges: meta.revision > meta.lastPublishedRevision,
            canPublish: hasDirectDeploy || pub.hasDeployHook,
          }
        }),
      )
      return okToolResult({
        hasDirectDeploy,
        count: items.length,
        domains: items,
      })
    }

    case 'upsert_domain': {
      const domain = normalizeDomain(getStringArg(args, 'domain'))
      if (!domain) return errorToolResult('缺少有效的 domain 参数')
      const [existing, settings] = await Promise.all([
        store.getDomain(domain),
        store.getSystemSettings(),
      ])

      const customPagesInput = args.customPages && typeof args.customPages === 'object'
        ? {
            ...(existing?.customPages ?? createDefaultDomainCustomPages()),
            ...(args.customPages as Record<string, unknown>),
          }
        : existing?.customPages

      const payload = domainConfigInputSchema.parse({
        domain,
        displayName: getStringArg(args, 'displayName') || existing?.displayName || domain,
        workerName: args.workerName !== undefined ? getStringArg(args, 'workerName') : (existing?.workerName ?? ''),
        cfAccountId: args.cfAccountId !== undefined ? getStringArg(args, 'cfAccountId') : (existing?.cfAccountId ?? ''),
        homeMode: args.homeMode ?? existing?.homeMode ?? 'landing',
        homeRedirectUrl: args.homeRedirectUrl !== undefined ? args.homeRedirectUrl : existing?.homeRedirectUrl,
        homeCardSlug: args.homeCardSlug !== undefined ? args.homeCardSlug : existing?.homeCardSlug,
        defaultRedirectStatus: args.defaultRedirectStatus ?? existing?.defaultRedirectStatus ?? settings.defaultRedirectStatus,
        cacheMaxAgeSeconds: args.cacheMaxAgeSeconds ?? existing?.cacheMaxAgeSeconds ?? settings.defaultCacheMaxAgeSeconds,
        webAnalyticsToken: existing?.webAnalyticsToken ?? '',
        analytics: existing?.analytics,
        customPages: customPagesInput,
      })

      const saved = await store.upsertDomain(payload, actor)
      return okToolResult({
        ok: true,
        domain: toPublicDomainConfig(saved),
      })
    }

    case 'delete_domain': {
      const domain = normalizeDomain(getStringArg(args, 'domain'))
      if (!domain) return errorToolResult('缺少有效的 domain 参数')
      if (args.confirm !== true) {
        return errorToolResult('删除域名属于破坏性操作，必须显式传入 confirm: true')
      }
      await store.deleteDomain(domain)
      return okToolResult({ ok: true, deletedDomain: domain })
    }

    case 'list_routes': {
      const domain = normalizeDomain(getStringArg(args, 'domain'))
      if (!domain) return errorToolResult('缺少有效的 domain 参数')
      const { data, etag } = await store.getRoutes(domain)
      return okToolResult({
        domain: data.domain,
        etag,
        count: data.routes.length,
        routes: data.routes,
      })
    }

    case 'upsert_route': {
      const domain = normalizeDomain(getStringArg(args, 'domain'))
      const target = getStringArg(args, 'target')
      if (!domain || !target) return errorToolResult('domain 与 target 不能为空')

      const [{ data: routesFile, etag }, cards, domainRec, settings] = await Promise.all([
        store.getRoutes(domain),
        store.listCards(domain),
        store.getDomain(domain),
        store.getSystemSettings(),
      ])

      let source = getStringArg(args, 'source')
      if (args.randomSlug === true || !source) {
        const occupied = [
          ...routesFile.routes.map(r => r.source.replace(/^\/+/, '').toLowerCase()),
          ...cards.map(c => c.slug.toLowerCase()),
        ]
        const len = typeof args.randomLength === 'number' ? args.randomLength : 6
        source = `/${generateRandomSlug({ length: len, existing: occupied })}`
      }
      else {
        source = normalizeRouteSource(source)
      }

      const id = getStringArg(args, 'id')
      const existingIdx = routesFile.routes.findIndex(r =>
        (id && r.id === id) || r.source.toLowerCase() === source.toLowerCase(),
      )
      const existing = existingIdx >= 0 ? routesFile.routes[existingIdx] : undefined

      const nextInput = redirectRuleInputSchema.parse({
        id: existing?.id || id || undefined,
        source,
        target,
        status: args.status ?? existing?.status ?? domainRec?.defaultRedirectStatus ?? settings.defaultRedirectStatus,
        enabled: args.enabled !== undefined ? Boolean(args.enabled) : (existing?.enabled ?? true),
        trackClicks: args.trackClicks !== undefined ? Boolean(args.trackClicks) : (existing?.trackClicks ?? false),
        note: args.note !== undefined ? String(args.note) : (existing?.note ?? ''),
        tags: Array.isArray(args.tags) ? args.tags.map(String) : (existing?.tags ?? []),
        expiresAt: args.expiresAt !== undefined ? args.expiresAt : (existing?.expiresAt ?? null),
      })

      const nextRoutes: Array<Parameters<D1ConfigStore['saveRoutes']>[1][number]> = [...routesFile.routes]
      if (existingIdx >= 0) {
        nextRoutes[existingIdx] = {
          ...existing!,
          ...nextInput,
          id: existing!.id,
        }
      }
      else {
        nextRoutes.push(nextInput)
      }

      const saved = await store.saveRoutes(domain, nextRoutes, actor, etag)
      const savedRule = saved.data.routes.find(r => r.source.toLowerCase() === source.toLowerCase())
      return okToolResult({
        ok: true,
        action: existingIdx >= 0 ? 'updated' : 'created',
        domain,
        route: savedRule,
        etag: saved.etag,
        warnings: saved.warnings,
      })
    }

    case 'delete_route': {
      const domain = normalizeDomain(getStringArg(args, 'domain'))
      const id = getStringArg(args, 'id')
      const rawSource = getStringArg(args, 'source')
      if (!domain || (!id && !rawSource)) {
        return errorToolResult('需要提供 domain 以及 id 或 source')
      }
      const { data: routesFile, etag } = await store.getRoutes(domain)
      const normalizedSource = rawSource ? normalizeRouteSource(rawSource).toLowerCase() : ''
      const remaining = routesFile.routes.filter((r) => {
        if (id && r.id === id) return false
        if (normalizedSource && r.source.toLowerCase() === normalizedSource) return false
        return true
      })
      if (remaining.length === routesFile.routes.length) {
        return errorToolResult('未找到匹配的短链规则')
      }
      const saved = await store.saveRoutes(domain, remaining, actor, etag)
      return okToolResult({
        ok: true,
        domain,
        removedCount: routesFile.routes.length - remaining.length,
        etag: saved.etag,
      })
    }

    case 'list_cards': {
      const domain = normalizeDomain(getStringArg(args, 'domain'))
      if (!domain) return errorToolResult('缺少有效的 domain 参数')
      const cards = await store.listCards(domain)
      return okToolResult({
        domain,
        count: cards.length,
        cards: cards.map(c => ({
          slug: c.slug,
          title: c.title,
          subtitle: c.subtitle,
          enabled: c.enabled,
          renderMode: c.renderMode,
          theme: c.theme,
          linkCount: c.links.length,
          updatedAt: c.updatedAt,
        })),
      })
    }

    case 'get_card': {
      const domain = normalizeDomain(getStringArg(args, 'domain'))
      const slug = getStringArg(args, 'slug')
      if (!domain || !slug) return errorToolResult('domain 与 slug 不能为空')
      const card = await store.getCard(domain, slug)
      if (!card) return errorToolResult(`卡片 /${slug} 不存在`)
      return okToolResult({ domain, card })
    }

    case 'upsert_card': {
      const domain = normalizeDomain(getStringArg(args, 'domain'))
      const rawCard = args.card
      const originalSlug = getStringArg(args, 'originalSlug') || undefined
      if (!domain || !rawCard || typeof rawCard !== 'object') {
        return errorToolResult('domain 与 card 对象不能为空')
      }

      const cardObj = { ...(rawCard as Record<string, unknown>) }
      if (cardObj.renderMode === 'json-render' && cardObj.jsonSpec) {
        const checked = autoFixAndValidateCardJsonSpec(cardObj.jsonSpec)
        if (!checked.valid || !checked.spec) {
          return errorToolResult(`jsonSpec 校验失败：${checked.issues.map(i => (i.path ? `${i.path}: ${i.message}` : i.message)).join('；')}`)
        }
        cardObj.jsonSpec = checked.spec
      }

      const parsed = cardInputSchema.parse(cardObj)
      const saved = await store.saveCard(domain, parsed, actor, originalSlug)
      return okToolResult({
        ok: true,
        domain,
        card: saved,
      })
    }

    case 'delete_card': {
      const domain = normalizeDomain(getStringArg(args, 'domain'))
      const slug = getStringArg(args, 'slug')
      if (!domain || !slug) return errorToolResult('domain 与 slug 不能为空')
      await store.deleteCard(domain, slug, actor)
      return okToolResult({ ok: true, domain, deletedSlug: slug })
    }

    case 'get_card_json_guide': {
      const includePresets = args.includePresets === true
      const prompt = getCardCatalogPrompt()
      if (!includePresets) {
        return okToolResult(prompt)
      }
      return okToolResult({
        guide: prompt,
        presets: CARD_JSON_PRESETS.map(p => ({
          id: p.id,
          name: p.name,
          description: p.description,
          spec: p.build({ title: 'Demo Creator', subtitle: '@creator', domain: 'example.com' }),
        })),
      })
    }

    case 'preview_artifacts': {
      const domain = normalizeDomain(getStringArg(args, 'domain'))
      if (!domain) return errorToolResult('缺少有效的 domain 参数')
      const [domainRecord, { data: routesFile }, cards, systemSettings] = await Promise.all([
        store.getDomain(domain),
        store.getRoutes(domain),
        store.listCards(domain),
        store.getSystemSettings(),
      ])
      const nowIso = new Date().toISOString()
      const effectiveAnalytics = mergeDomainAnalytics(
        systemSettings.defaultAnalytics,
        domainRecord?.analytics,
        domainRecord?.webAnalyticsToken,
      )
      const cfg = domainRecord ?? {
        domain,
        displayName: domain,
        workerName: '',
        cfAccountId: '',
        deployHookUrl: '',
        webAnalyticsToken: effectiveAnalytics.cloudflare.token,
        analytics: effectiveAnalytics,
        customPages: createDefaultDomainCustomPages(),
        defaultRedirectStatus: systemSettings.defaultRedirectStatus,
        homeMode: 'landing' as const,
        homeRedirectUrl: undefined,
        homeCardSlug: undefined,
        cacheMaxAgeSeconds: systemSettings.defaultCacheMaxAgeSeconds,
        createdAt: nowIso,
        updatedAt: nowIso,
      }
      const bundle = buildDirectUploadSiteBundle({
        domainConfig: cfg,
        routes: routesFile.routes,
        cards,
        globalSettings: systemSettings,
      })
      return okToolResult({
        domain,
        homeMode: cfg.homeMode,
        staticRedirects: bundle.staticRedirects,
        dynamicRedirects: bundle.dynamicRedirects,
        trackedPagesCount: bundle.trackedPagesCount,
        enabledCardsCount: bundle.enabledCardsCount,
        files: bundle.files.map(f => f.path),
        redirects: bundle.redirectsContent,
        headers: bundle.headersContent,
        warnings: bundle.warnings,
        errors: bundle.errors,
      })
    }

    case 'publish_domain': {
      const domain = normalizeDomain(getStringArg(args, 'domain'))
      if (!domain) return errorToolResult('缺少有效的 domain 参数')
      const rawMode = getStringArg(args, 'mode')
      const mode = rawMode === 'direct' || rawMode === 'hook' ? rawMode : 'auto'
      const bindDomain = args.bindDomain !== false
      const result = await publishDomainNow({
        store,
        env,
        domain,
        actor,
        mode,
        bindDomain,
        fetcher,
      })
      return okToolResult(result)
    }

    default:
      return errorToolResult(`未知的 MCP 工具：${name}`)
  }
}

export async function handleMcpJsonRpcRequest(
  req: JsonRpcRequest,
  ctx: HandleMcpContext,
): Promise<JsonRpcResponse | null> {
  const isNotification = req.id === undefined

  if (req.jsonrpc !== '2.0' || typeof req.method !== 'string') {
    return {
      jsonrpc: '2.0',
      id: req.id ?? null,
      error: { code: -32600, message: 'Invalid JSON-RPC 2.0 request' },
    }
  }

  // Standard MCP notifications require no JSON-RPC response body
  if (req.method.startsWith('notifications/') || isNotification) {
    return null
  }

  const id = req.id ?? null
  const params = (req.params && typeof req.params === 'object') ? req.params : {}

  try {
    switch (req.method) {
      case 'initialize': {
        return {
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: MCP_PROTOCOL_VERSION,
            capabilities: {
              tools: { listChanged: false },
              resources: { subscribe: false, listChanged: false },
            },
            serverInfo: {
              name: 'redirector-mcp',
              version: '1.0.0',
            },
            instructions: 'Redirector 远程 MCP 服务：可直接管理多域名配置、短链跳转（支持随机短码与统计开关）、标准/json-render 聚合卡片，并一键直推部署为 Cloudflare 零额度静态 Worker。',
          },
        }
      }

      case 'ping': {
        return { jsonrpc: '2.0', id, result: {} }
      }

      case 'tools/list': {
        return {
          jsonrpc: '2.0',
          id,
          result: {
            tools: REDIRECTOR_MCP_TOOLS,
          },
        }
      }

      case 'tools/call': {
        const toolName = typeof params.name === 'string' ? params.name : ''
        const toolArgs = (params.arguments && typeof params.arguments === 'object')
          ? (params.arguments as Record<string, unknown>)
          : {}
        if (!toolName) {
          return {
            jsonrpc: '2.0',
            id,
            error: { code: -32602, message: 'Missing tool name' },
          }
        }
        const toolResult = await executeMcpTool(toolName, toolArgs, ctx)
        return {
          jsonrpc: '2.0',
          id,
          result: toolResult,
        }
      }

      case 'resources/list': {
        return {
          jsonrpc: '2.0',
          id,
          result: {
            resources: [
              {
                uri: 'redirector://card-catalog-prompt',
                name: 'Redirector json-render Card Catalog Guide',
                description: '完整的 14 个 Bento 组件 Catalog、安全规范与 jsonSpec 生成提示词。',
                mimeType: 'text/markdown',
              },
            ],
          },
        }
      }

      case 'resources/read': {
        const uri = typeof params.uri === 'string' ? params.uri : ''
        if (uri === 'redirector://card-catalog-prompt') {
          return {
            jsonrpc: '2.0',
            id,
            result: {
              contents: [
                {
                  uri,
                  mimeType: 'text/markdown',
                  text: getCardCatalogPrompt(),
                },
              ],
            },
          }
        }
        return {
          jsonrpc: '2.0',
          id,
          error: { code: -32602, message: `Unknown resource URI: ${uri}` },
        }
      }

      default:
        return {
          jsonrpc: '2.0',
          id,
          error: { code: -32601, message: `Method not found: ${req.method}` },
        }
    }
  }
  catch (err) {
    const message = err instanceof Error
      ? err.message
      : (typeof err === 'object' && err !== null && 'message' in err ? String((err as { message: unknown }).message) : 'Internal server error')

    // For tools/call errors, return MCP tool-level isError result so the LLM sees the actionable message
    if (req.method === 'tools/call') {
      return {
        jsonrpc: '2.0',
        id,
        result: errorToolResult(message),
      }
    }

    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32603, message },
    }
  }
}
