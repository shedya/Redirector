import type { RedirectRule } from '../schemas/route'
import type { DomainAnalytics, PublicDomainConfig } from '../schemas/domain'
import {
  CF_MAX_DYNAMIC_REDIRECTS,
  CF_MAX_HEADER_LINE_LENGTH,
  CF_MAX_HEADER_RULES,
  CF_MAX_REDIRECT_LINE_LENGTH,
  CF_MAX_STATIC_REDIRECTS,
  DIRECT_PASS_PATH_PREFIX,
  isDynamicRedirectSource,
  isTrackableStaticSource,
  normalizeRouteSource,
  RAW_REDIRECT_PATH_PREFIX,
  type RedirectStatus,
  validateRedirectSourcePattern,
  validateRedirectTarget,
} from '../schemas/common'
import {
  hasAnyAnalyticsProvider,
  isSafeAnalyticsHttpUrl,
  isValidGa4MeasurementId,
  resolveDomainAnalytics,
} from './analytics'

export interface RedirectConflictError {
  code:
    | 'INVALID_SOURCE'
    | 'INVALID_TARGET'
    | 'DUPLICATE_SOURCE'
    | 'CARD_COLLISION'
    | 'LINE_TOO_LONG'
    | 'STATIC_LIMIT_EXCEEDED'
    | 'DYNAMIC_LIMIT_EXCEEDED'
  source?: string
  message: string
}

export interface TrackedRedirectPage {
  source: string
  rawRedirectPath: string
  outputFile: string
  target: string
  status: number
}

export interface GenerateRedirectsOptions {
  domain: string
  cardSlugs: string[]
  homeMode?: PublicDomainConfig['homeMode']
  homeRedirectUrl?: string
  homeRedirectStatus?: RedirectStatus
  webAnalyticsToken?: string
  analytics?: DomainAnalytics
  now?: Date
}

export interface GenerateRedirectsResult {
  content: string
  staticCount: number
  dynamicCount: number
  hasRawFallbackRule: boolean
  trackedRoutes: TrackedRedirectPage[]
  skippedDisabledCount: number
  skippedExpiredCount: number
  warnings: string[]
  errors: RedirectConflictError[]
}

/**
 * Validates routes against Cloudflare Workers Static Assets limits, reserved paths,
 * duplicate sources, and card slug collisions, then emits a deterministic `_redirects` file.
 *
 * Scheme A — Zero-Worker-Quota Per-Route Tracking (full 2,000 static slots + 1 dynamic fallback slot):
 * - Untracked static route (`/cf`): emits 1 static line `/cf <target> <301|302|307|308>`.
 * - Tracked static route (`/gh`):
 *   - Static file emitted directly at `/gh.html` (served as HTTP 200 at `/gh` for browsers with 0 extra hops
 *     and clean `/gh` path in Cloudflare Web Analytics).
 *   - `_redirects` emits ONLY 1 static line `/_r/gh <target> <301|302|307|308>` (so static capacity stays 2,000!).
 * - When >= 1 route enables browser tracking, `_redirects` appends ONE dynamic fallback line (1/100):
 *   `/_r/* /_d/:splat 307` (307 preserves HTTP method & query string on non-browser fallback hops).
 * - Paired with 2 free Cloudflare Zone URL Rewrite Rules:
 *   1. Non-browser (`curl`/bots) on normal paths -> internal rewrite to `/_r<path>` (tracked routes hit
 *      `/_r/gh` in 1 hop; untracked routes/cards bounce to `/_d<path>` preserving `?query`).
 *   2. Requests to `/_d/*` -> internal `wildcard_replace` strips `/_d` back to `<path>` so `curl -L`
 *      hits untracked routes, dynamic rules, cards, or 404 cleanly without looping.
 *
 * Critical CF invariant: Static redirect rules MUST appear before dynamic (splat/placeholder) rules.
 */
export function generateRedirectsFile(
  routes: RedirectRule[],
  options: GenerateRedirectsOptions,
): GenerateRedirectsResult {
  const now = options.now ?? new Date()
  const enabledCardSlugs = [...new Set(options.cardSlugs.map(s => s.trim().toLowerCase()).filter(Boolean))]
  const cardSlugSet = new Set(enabledCardSlugs)
  const errors: RedirectConflictError[] = []
  const warnings: string[] = []

  const seenSources = new Set<string>()
  const staticLines: string[] = []
  const trackedRawLines: string[] = []
  const dynamicLines: string[] = []
  const trackedRoutes: TrackedRedirectPage[] = []
  let skippedDisabledCount = 0
  let skippedExpiredCount = 0

  const effectiveRoutes: Array<{ source: string, target: string, status: number, trackClicks: boolean }> = []

  if (options.homeMode === 'redirect' && options.homeRedirectUrl) {
    effectiveRoutes.push({
      source: '/',
      target: options.homeRedirectUrl.trim(),
      status: options.homeRedirectStatus ?? 302,
      trackClicks: false,
    })
  }

  for (const rule of routes) {
    if (!rule.enabled) {
      skippedDisabledCount++
      continue
    }
    if (rule.expiresAt) {
      const expiresMs = Date.parse(rule.expiresAt)
      if (!Number.isNaN(expiresMs) && expiresMs <= now.getTime()) {
        skippedExpiredCount++
        continue
      }
    }

    const source = normalizeRouteSource(rule.source)
    const target = rule.target.trim()

    // If homeMode === 'redirect' already added `/`, allow explicit route `/` only once
    if (source === '/' && options.homeMode === 'redirect' && options.homeRedirectUrl) {
      warnings.push('首页已配置为重定向模式，忽略重复的根路径 "/" 跳转规则')
      continue
    }

    effectiveRoutes.push({
      source,
      target,
      status: rule.status,
      trackClicks: Boolean(rule.trackClicks),
    })
  }

  for (const item of effectiveRoutes) {
    const sourceErr = validateRedirectSourcePattern(item.source)
    if (sourceErr) {
      errors.push({ code: 'INVALID_SOURCE', source: item.source, message: `${item.source}: ${sourceErr}` })
      continue
    }

    const targetErr = validateRedirectTarget(item.target)
    if (targetErr) {
      errors.push({ code: 'INVALID_TARGET', source: item.source, message: `${item.source}: ${targetErr}` })
      continue
    }

    const normalizedKey = item.source.toLowerCase()
    if (seenSources.has(normalizedKey)) {
      errors.push({
        code: 'DUPLICATE_SOURCE',
        source: item.source,
        message: `重复的跳转源路径 "${item.source}"`,
      })
      continue
    }
    seenSources.add(normalizedKey)

    // Check collision against prerendered card pages /{slug}/index.html
    // CF `_redirects` and direct `<source>.html` assets would collide with card pages.
    const bareSlug = normalizedKey.replace(/^\/+/, '')
    if (bareSlug && !bareSlug.includes('/') && cardSlugSet.has(bareSlug)) {
      errors.push({
        code: 'CARD_COLLISION',
        source: item.source,
        message: `短链路径 "${item.source}" 与聚合卡片页 "/${bareSlug}" 冲突`,
      })
      continue
    }

    if (item.status === 301 || item.status === 308) {
      warnings.push(`规则 "${item.source}" 使用 ${item.status} 永久跳转，浏览器会强缓存且无法通过 _headers 缩短缓存时间`)
    }

    const dynamic = isDynamicRedirectSource(item.source)
    if (dynamic) {
      const line = `${item.source} ${item.target} ${item.status}`
      if (line.length > CF_MAX_REDIRECT_LINE_LENGTH) {
        errors.push({
          code: 'LINE_TOO_LONG',
          source: item.source,
          message: `规则 "${item.source}" 长度 (${line.length}) 超过 Cloudflare 单行 ${CF_MAX_REDIRECT_LINE_LENGTH} 字符限制`,
        })
        continue
      }
      dynamicLines.push(line)
      if (item.trackClicks) {
        warnings.push(`动态规则 "${item.source}" 不支持预渲染浏览器统计页，将保持原生 ${item.status} 跳转`)
      }
    }
    else if (item.trackClicks && isTrackableStaticSource(item.source)) {
      const rawRedirectPath = `${RAW_REDIRECT_PATH_PREFIX}${item.source}`
      const rawLine = `${rawRedirectPath} ${item.target} ${item.status}`

      if (rawLine.length > CF_MAX_REDIRECT_LINE_LENGTH) {
        errors.push({
          code: 'LINE_TOO_LONG',
          source: item.source,
          message: `统计规则 "${item.source}" 长度 (${rawLine.length}) 超过 Cloudflare 单行 ${CF_MAX_REDIRECT_LINE_LENGTH} 字符限制`,
        })
        continue
      }

      trackedRawLines.push(rawLine)
      trackedRoutes.push({
        source: item.source,
        rawRedirectPath,
        outputFile: `${item.source}.html`,
        target: item.target,
        status: item.status,
      })
    }
    else {
      if (item.trackClicks) {
        warnings.push(`规则 "${item.source}" 路径格式不支持预渲染静态统计页，将保持原生 ${item.status} 跳转`)
      }
      const line = `${item.source} ${item.target} ${item.status}`
      if (line.length > CF_MAX_REDIRECT_LINE_LENGTH) {
        errors.push({
          code: 'LINE_TOO_LONG',
          source: item.source,
          message: `规则 "${item.source}" 长度 (${line.length}) 超过 Cloudflare 单行 ${CF_MAX_REDIRECT_LINE_LENGTH} 字符限制`,
        })
        continue
      }
      staticLines.push(line)
    }
  }

  if (
    trackedRoutes.length > 0
    && (options.analytics !== undefined || options.webAnalyticsToken !== undefined)
    && !hasAnyAnalyticsProvider(options.analytics, options.webAnalyticsToken)
  ) {
    warnings.push('当前域名已启用浏览器统计页，但尚未配置任何统计平台（Cloudflare / PostHog / Umami / Plausible / GA4 / Custom Beacon），统计页将直接执行 JS 跳转')
  }

  const allStaticLines = [...staticLines, ...trackedRawLines]
  const hasRawFallbackRule = trackedRoutes.length > 0
  const fallbackDynamicLine = `${RAW_REDIRECT_PATH_PREFIX}/* ${DIRECT_PASS_PATH_PREFIX}/:splat 307`
  const allDynamicLines = hasRawFallbackRule
    ? [...dynamicLines, fallbackDynamicLine]
    : [...dynamicLines]

  if (allStaticLines.length > CF_MAX_STATIC_REDIRECTS) {
    errors.push({
      code: 'STATIC_LIMIT_EXCEEDED',
      message: `静态跳转规则数量 (${allStaticLines.length}) 超过 Cloudflare 上限 ${CF_MAX_STATIC_REDIRECTS} 条`,
    })
  }

  if (allDynamicLines.length > CF_MAX_DYNAMIC_REDIRECTS) {
    errors.push({
      code: 'DYNAMIC_LIMIT_EXCEEDED',
      message: `动态通配/占位符规则数量 (${allDynamicLines.length}) 超过 Cloudflare 上限 ${CF_MAX_DYNAMIC_REDIRECTS} 条${hasRawFallbackRule ? '（含 1 条 /_r/* 非浏览器兜底规则）' : ''}`,
    })
  }

  const lines: string[] = [
    `# Generated by Redirector for ${options.domain}`,
    `# Static rules: ${allStaticLines.length}/${CF_MAX_STATIC_REDIRECTS} | Dynamic rules: ${allDynamicLines.length}/${CF_MAX_DYNAMIC_REDIRECTS} | Tracked HTML pages: ${trackedRoutes.length}`,
    '# NOTE: Static rules must precede dynamic rules in Cloudflare _redirects.',
  ]

  if (staticLines.length > 0) {
    lines.push('', '# --- Static Redirects (Untracked, 1 line each) ---', ...staticLines)
  }
  if (trackedRawLines.length > 0) {
    lines.push('', '# --- Tracked Routes Non-Browser / curl Direct Redirects (/_r/*, 1 line each) ---', ...trackedRawLines)
  }
  if (dynamicLines.length > 0) {
    lines.push('', '# --- Dynamic Redirects ---', ...dynamicLines)
  }
  if (hasRawFallbackRule) {
    lines.push(
      '',
      '# --- Non-Browser Fallback for Untracked Routes & Cards (1 dynamic slot total, preserves method & query) ---',
      fallbackDynamicLine,
    )
  }

  return {
    content: `${lines.join('\n')}\n`,
    staticCount: allStaticLines.length,
    dynamicCount: allDynamicLines.length,
    hasRawFallbackRule,
    trackedRoutes,
    skippedDisabledCount,
    skippedExpiredCount,
    warnings,
    errors,
  }
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

function safeInlineJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
}

export interface TrackingRedirectHtmlOptions {
  source: string
  target: string
  domain: string
  webAnalyticsToken?: string
  analytics?: DomainAnalytics
}

/**
 * Generates an ultra-lightweight (~1.5–3 KB) standalone static HTML page for `<source>.html`
 * (served directly at `<source>` with HTTP 200 under Cloudflare `auto-trailing-slash`).
 * Runs zero Nuxt/Vue hydration bundle, fires configured multi-provider analytics scripts/beacons
 * (Cloudflare Web Analytics, PostHog zero-SDK `/i/v0/e/`, Umami, Plausible, GA4, Custom Beacon)
 * before `window.location.replace(target)`, and falls back cleanly via `<noscript>` meta-refresh.
 */
export function generateTrackingRedirectHtml(options: TrackingRedirectHtmlOptions): string {
  const escapedTarget = escapeHtmlAttr(options.target)
  const escapedSource = escapeHtmlAttr(options.source)
  const escapedDomain = escapeHtmlAttr(options.domain)
  const resolved = resolveDomainAnalytics(options.analytics, options.webAnalyticsToken)

  const headScriptTags: string[] = []
  let externalScriptCount = 0
  const doneHandlers = 'onload="this.dataset.rDone=\'1\';window.__rCheck&&window.__rCheck()" onerror="this.dataset.rDone=\'0\';window.__rCheck&&window.__rCheck()"'

  if (resolved.cloudflare.token) {
    externalScriptCount++
    headScriptTags.push(
      `<script async data-r-wa="1" src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon="${escapeHtmlAttr(JSON.stringify({ token: resolved.cloudflare.token }))}" ${doneHandlers}></script>`,
    )
  }

  if (resolved.umami.websiteId && isSafeAnalyticsHttpUrl(resolved.umami.scriptUrl)) {
    externalScriptCount++
    headScriptTags.push(
      `<script async data-r-wa="1" src="${escapeHtmlAttr(resolved.umami.scriptUrl)}" data-website-id="${escapeHtmlAttr(resolved.umami.websiteId)}" ${doneHandlers}></script>`,
    )
  }

  if (resolved.plausible.domain && isSafeAnalyticsHttpUrl(resolved.plausible.scriptUrl)) {
    externalScriptCount++
    const plausibleDomain = resolved.plausible.domain || options.domain
    headScriptTags.push(
      `<script async data-r-wa="1" src="${escapeHtmlAttr(resolved.plausible.scriptUrl)}" data-domain="${escapeHtmlAttr(plausibleDomain)}" ${doneHandlers}></script>`,
    )
  }

  if (resolved.ga4.measurementId && isValidGa4MeasurementId(resolved.ga4.measurementId)) {
    externalScriptCount++
    const ga4Id = resolved.ga4.measurementId
    headScriptTags.push(
      `<script async data-r-wa="1" src="https://www.googletagmanager.com/gtag/js?id=${escapeHtmlAttr(encodeURIComponent(ga4Id))}" ${doneHandlers}></script>`,
      `<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config',${safeInlineJson(ga4Id)},{transport_type:'beacon'});gtag('event','shortlink_click',{shortlink_source:${safeInlineJson(options.source)},shortlink_target:${safeInlineJson(options.target)},transport_type:'beacon'});</script>`,
    )
  }

  const hasPostHog = Boolean(resolved.posthog.apiKey && isSafeAnalyticsHttpUrl(resolved.posthog.apiHost))
  const hasCustomBeacon = Boolean(
    resolved.customBeacon.endpointUrl && isSafeAnalyticsHttpUrl(resolved.customBeacon.endpointUrl),
  )
  const hasBeacons = hasPostHog || hasCustomBeacon

  const inlineLines: string[] = [
    `var target=${safeInlineJson(options.target)};`,
    'var done=false;',
    'function go(){if(!done){done=true;window.location.replace(target);}}',
  ]

  if (hasBeacons) {
    inlineLines.push(
      'function send(u,p,ct){var b=JSON.stringify(p),ok=false;try{if(navigator.sendBeacon){ok=navigator.sendBeacon(u,new Blob([b],{type:\'text/plain\'}));}}catch(e){}if(!ok&&window.fetch){try{fetch(u,{method:\'POST\',mode:\'cors\',keepalive:true,headers:{\'Content-Type\':ct},body:b}).catch(function(){});}catch(e){}}}',
    )
  }

  if (hasPostHog) {
    const posthogEndpoint = `${resolved.posthog.apiHost}/i/v0/e/`
    inlineLines.push(
      'var did=\'\';try{did=sessionStorage.getItem(\'__redirector_anon_id\')||\'\';if(!did){did=(window.crypto&&crypto.randomUUID)?crypto.randomUUID():(\'anon_\'+Date.now().toString(36)+\'_\'+Math.random().toString(36).slice(2,10));sessionStorage.setItem(\'__redirector_anon_id\',did);}}catch(e){did=(window.crypto&&crypto.randomUUID)?crypto.randomUUID():(\'anon_\'+Date.now().toString(36)+\'_\'+Math.random().toString(36).slice(2,10));}',
      `send(${safeInlineJson(posthogEndpoint)},{api_key:${safeInlineJson(resolved.posthog.apiKey)},event:'$pageview',distinct_id:did,properties:{distinct_id:did,$process_person_profile:false,$current_url:location.href,$host:location.host||${safeInlineJson(options.domain)},$pathname:location.pathname||${safeInlineJson(options.source)},$referrer:document.referrer||'',$lib:'redirector-beacon',shortlink_source:${safeInlineJson(options.source)},shortlink_target:target}},'text/plain');`,
    )
  }

  if (hasCustomBeacon) {
    inlineLines.push(
      `send(${safeInlineJson(resolved.customBeacon.endpointUrl)},{event:'shortlink_click',domain:${safeInlineJson(options.domain)},source:${safeInlineJson(options.source)},target:target,url:location.href,referrer:document.referrer||'',ts:new Date().toISOString()},'application/json');`,
    )
  }

  if (externalScriptCount === 0 && !hasBeacons) {
    inlineLines.push('go();')
  }
  else if (externalScriptCount === 0 && hasBeacons) {
    inlineLines.push('setTimeout(go,80);')
  }
  else {
    const settledAction = hasBeacons
      ? 'setTimeout(go,120);'
      : 'if(ok>0){setTimeout(go,120);}else{go();}'
    inlineLines.push(
      'var scripts=document.querySelectorAll(\'script[data-r-wa="1"]\');',
      `if(!scripts.length){${hasBeacons ? 'setTimeout(go,80);' : 'go();'}return;}`,
      `function check(){var s=0,ok=0;for(var i=0;i<scripts.length;i++){var d=scripts[i].dataset.rDone;if(d){s++;if(d==='1')ok++;}}if(s>=scripts.length){${settledAction}}}`,
      'window.__rCheck=check;',
      'check();',
      'setTimeout(go,450);',
    )
  }

  const headBlock = headScriptTags.length > 0 ? `${headScriptTags.join('\n')}\n` : ''

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<meta name="referrer" content="strict-origin-when-cross-origin">
<title>Redirecting · ${escapedDomain}${escapedSource}</title>
<noscript><meta http-equiv="refresh" content="0;url=${escapedTarget}"></noscript>
${headBlock}<style>
:root{color-scheme:light dark}
body{margin:0;min-height:100dvh;display:grid;place-items:center;font-family:system-ui,-apple-system,sans-serif;background:#fafafa;color:#18181b}
@media(prefers-color-scheme:dark){body{background:#09090b;color:#f4f4f5}}
.box{text-align:center;padding:24px;max-width:420px}
.msg{font-size:14px;opacity:.75;margin:0 0 12px}
a{font-size:13px;color:inherit;opacity:.85;word-break:break-all}
</style>
</head>
<body>
<main class="box">
<p class="msg">正在跳转至目标页面...</p>
<a href="${escapedTarget}" rel="noopener noreferrer">${escapedTarget}</a>
</main>
<script>
(function(){
${inlineLines.join('\n')}
})();
</script>
</body>
</html>
`
}

export interface CloudflareRewriteRuleItem {
  id: 'non-browser-raw' | 'strip-direct-pass'
  step: number
  ruleName: string
  purpose: string
  filterExpression: string
  rewritePathExpression: string
  queryStrategy: 'preserve'
}

export interface CloudflareTrackingRewriteConfig {
  rules: CloudflareRewriteRuleItem[]
  notes: string[]
}

/**
 * Generates 2 Cloudflare Free-plan-compatible Transform Rules (URL Rewrite, Free gives 10/zone, 0 Worker quota):
 * 1. Non-browser (`curl`, `wget`, scripts, bots) -> internal rewrite `<path>` to `/_r<path>`:
 *    - Tracked routes hit static `/_r/gh <target> <status>` on hop 1 directly (full 301/302/307/308 & query preserved).
 *    - Untracked routes & cards miss static `/_r/*` and hit the single dynamic fallback `/_r/* /_d/:splat 307`.
 * 2. Requests to `/_d/*` -> internal `wildcard_replace` strips `/_d` back to `<path>` (query preserved)
 *    so `curl -L` resolves untracked routes, dynamic rules, cards, or 404 with zero loops.
 */
export function buildCloudflareTrackingRewriteRules(domain: string): CloudflareTrackingRewriteConfig {
  const safeHost = domain.trim().toLowerCase()

  const nonBrowserFilter = [
    `http.host eq "${safeHost}"`,
    `and not http.request.uri.path in {"/" "${RAW_REDIRECT_PATH_PREFIX}" "${DIRECT_PASS_PATH_PREFIX}" "/favicon.ico" "/robots.txt" "/sitemap.xml" "/404.html"}`,
    `and not starts_with(http.request.uri.path, "${RAW_REDIRECT_PATH_PREFIX}/")`,
    `and not starts_with(http.request.uri.path, "${DIRECT_PASS_PATH_PREFIX}/")`,
    `and not starts_with(http.request.uri.path, "/_nuxt/")`,
    `and not (http.request.headers["sec-fetch-mode"][0] eq "navigate" or (lower(http.user_agent) contains "mozilla" and not lower(http.user_agent) contains "curl" and not lower(http.user_agent) contains "wget" and not lower(http.user_agent) contains "bot" and not lower(http.user_agent) contains "spider" and not lower(http.user_agent) contains "crawler" and not lower(http.user_agent) contains "python" and not lower(http.user_agent) contains "go-http" and any(http.request.headers["accept"][*] contains "text/html")))`,
  ].join(' ')

  const stripDirectPassFilter = `http.host eq "${safeHost}" and starts_with(http.request.uri.path, "${DIRECT_PASS_PATH_PREFIX}/")`

  return {
    rules: [
      {
        id: 'non-browser-raw',
        step: 1,
        ruleName: `Redirector 1/2: Non-Browser -> /_r/* (${safeHost})`,
        purpose: '仅当 curl / 脚本 / 爬虫访问普通路径时，边缘静默改写到 /_r<路径>（命中勾选统计的静态短链即第一跳直出 301/302/307/308）',
        filterExpression: nonBrowserFilter,
        rewritePathExpression: `concat("${RAW_REDIRECT_PATH_PREFIX}", http.request.uri.path)`,
        queryStrategy: 'preserve',
      },
      {
        id: 'strip-direct-pass',
        step: 2,
        ruleName: `Redirector 2/2: Strip /_d/* Direct Pass (${safeHost})`,
        purpose: '当 curl -L 收到未勾选短链/卡片的 307 /_d/<路径> 折返时，剥离 /_d 前缀还原真实路径并完整保留 ?query 参数',
        filterExpression: stripDirectPassFilter,
        rewritePathExpression: `wildcard_replace(http.request.uri.path, r"${DIRECT_PASS_PATH_PREFIX}/*", r"/\${1}")`,
        queryStrategy: 'preserve',
      },
    ],
    notes: [
      '位置：Cloudflare Dashboard → 目标域名 Zone → Rules → Transform Rules → URL Rewrite Rules → Create rule（Free 套餐送 10 条，本方案占 2 条，0 Worker 额度）。',
      '满血静态配额：每条短链（无论是否勾选统计）只占 1 行静态 _redirects（完整 2,000 条），仅全局占 1 条动态额度（/_r/* /_d/:splat 307）。',
      '勾选统计（如 /gh）：浏览器直接 200 命中 /gh.html（0 次多余跳转，地址栏与 Web Analytics 均保持 /gh）；curl -I /gh 第一跳直接返回自定义 301/302/307/308。',
      '未勾选统计（如 /cf）：浏览器直接 1 跳 301/302/307/308；curl -L /cf?a=1 经 /_d/cf?a=1 折返后完整保留参数并按自定义状态码跳转。',
      '提示：若该域名所有短链均取消勾选统计，构建不会生成 /_r/* 兜底规则，请同时停用 Cloudflare 规则 1。',
    ],
  }
}

export interface GenerateHeadersOptions {
  domain: string
  cacheMaxAgeSeconds?: number
  enableAdmin?: boolean
}

export interface GenerateHeadersResult {
  content: string
  ruleCount: number
  errors: string[]
}

interface HeaderBlock {
  path: string
  headers: Array<{ name: string, value: string, detachFirst?: boolean }>
}

/**
 * Generates Cloudflare Workers Static Assets `_headers`.
 *
 * Important CF rules:
 * 1. `_headers` applies ONLY to static assets (not `_redirects` or Worker API responses).
 * 2. Matching blocks stack header values unless `! <Header>` detaches prior values first.
 *    Therefore we always emit `! Cache-Control` before overriding `Cache-Control` on more specific paths.
 */
export function generateHeadersFile(options: GenerateHeadersOptions): GenerateHeadersResult {
  const maxAge = Math.max(0, Math.min(86400, Math.floor(options.cacheMaxAgeSeconds ?? 60)))
  const enableAdmin = options.enableAdmin !== false

  const blocks: HeaderBlock[] = [
    {
      path: '/*',
      headers: [
        { name: 'Cache-Control', value: `public, max-age=${maxAge}, must-revalidate`, detachFirst: true },
        { name: 'X-Content-Type-Options', value: 'nosniff' },
        { name: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      ],
    },
    {
      path: '/_nuxt/*',
      headers: [
        { name: 'Cache-Control', value: 'public, max-age=31536000, immutable', detachFirst: true },
      ],
    },
    {
      path: '/_nuxt/builds/*',
      headers: [
        { name: 'Cache-Control', value: 'public, max-age=1, must-revalidate', detachFirst: true },
      ],
    },
    {
      path: 'https://:worker.:account.workers.dev/*',
      headers: [
        { name: 'X-Robots-Tag', value: 'noindex, nofollow' },
      ],
    },
  ]

  if (enableAdmin) {
    blocks.push({
      path: '/admin/*',
      headers: [
        { name: 'Cache-Control', value: 'no-store', detachFirst: true },
        { name: 'X-Frame-Options', value: 'DENY' },
        { name: 'X-Robots-Tag', value: 'noindex, nofollow' },
        { name: 'Referrer-Policy', value: 'same-origin', detachFirst: true },
      ],
    })
  }

  const errors: string[] = []
  if (blocks.length > CF_MAX_HEADER_RULES) {
    errors.push(`_headers 规则块数量 (${blocks.length}) 超过上限 ${CF_MAX_HEADER_RULES}`)
  }

  const outputLines: string[] = [
    `# Generated by Redirector for ${options.domain}`,
    '# Detach directives (! Header) prevent Cloudflare header stacking across overlapping rules.',
  ]

  for (const block of blocks) {
    outputLines.push('', block.path)
    for (const h of block.headers) {
      if (h.detachFirst) {
        outputLines.push(`  ! ${h.name}`)
      }
      const line = `  ${h.name}: ${h.value}`
      if (line.length > CF_MAX_HEADER_LINE_LENGTH) {
        errors.push(`Header 行超长 (${line.length} > ${CF_MAX_HEADER_LINE_LENGTH}): ${block.path}`)
      }
      outputLines.push(line)
    }
  }

  return {
    content: `${outputLines.join('\n')}\n`,
    ruleCount: blocks.length,
    errors,
  }
}
