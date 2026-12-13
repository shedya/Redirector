import { describe, expect, it, vi } from 'vitest'
import {
  CF_MAX_DYNAMIC_REDIRECTS,
  CF_MAX_STATIC_REDIRECTS,
  isReservedPath,
  isTrackableStaticSource,
  normalizeDomain,
  normalizeRouteSource,
} from '../shared/schemas/common'
import { cardConfigSchema } from '../shared/schemas/card'
import { domainAnalyticsSchema, type DomainAnalytics } from '../shared/schemas/domain'
import type { RedirectRule } from '../shared/schemas/route'
import {
  buildAnalyticsHeadScripts,
  createDefaultDomainAnalytics,
  generateUuidV7,
  hasAnyAnalyticsProvider,
  isCustomPostHogHost,
  isValidUuidV7,
  listEnabledAnalyticsProviders,
  mergeDomainAnalytics,
  resolveDomainAnalytics,
  sendClientAnalyticsBeacon,
} from '../shared/utils/analytics'
import {
  buildCloudflareTrackingRewriteRules,
  generateHeadersFile,
  generateRedirectsFile,
  generateTrackingRedirectHtml,
} from '../shared/utils/cloudflare-artifacts'
import {
  generateRandomRouteSource,
  generateRandomSlug,
  RANDOM_SLUG_ALPHABET,
} from '../shared/utils/random-slug'
import {
  renderStaticCardHtml,
  renderStaticLandingHtml,
} from '../shared/utils/static-site-renderer'
import { queryD1Rest, resolveD1RestCredentials } from '../scripts/sync-d1'

function makeRule(partial: Partial<RedirectRule> & Pick<RedirectRule, 'source' | 'target'>): RedirectRule {
  const now = '2026-12-11T00:00:00.000Z'
  return {
    id: partial.id ?? `id-${partial.source}`,
    source: partial.source,
    target: partial.target,
    status: partial.status ?? 302,
    enabled: partial.enabled ?? true,
    trackClicks: partial.trackClicks ?? false,
    note: partial.note ?? '',
    tags: partial.tags ?? [],
    expiresAt: partial.expiresAt ?? null,
    createdAt: now,
    updatedAt: now,
  }
}

function extractInlineScripts(html: string): string[] {
  const scripts: string[] = []
  const re = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi
  for (const match of html.matchAll(re)) {
    scripts.push(match[1] ?? '')
  }
  return scripts
}

function makeFullAnalytics(): DomainAnalytics {
  return {
    cloudflare: { token: 'cf-tok-123' },
    posthog: { apiKey: 'phc_demo_123', apiHost: 'https://eu.i.posthog.com' },
    umami: { websiteId: 'umami-site-456', scriptUrl: 'https://analytics.example.com/script.js' },
    plausible: { domain: 'go.example.com', scriptUrl: 'https://plausible.example.com/js/script.js' },
    ga4: { measurementId: 'G-ABCD123456' },
    customBeacon: { endpointUrl: 'https://collector.example.com/ingest' },
  }
}

describe('common validators & normalizers', () => {
  it('normalizes domains and route sources safely', () => {
    expect(normalizeDomain('  HTTPS://Go.Example.COM/foo:443 ')).toBe('go.example.com')
    expect(normalizeRouteSource('gh/')).toBe('/gh')
    expect(normalizeRouteSource('//promo///2026/')).toBe('/promo/2026')
    expect(normalizeRouteSource('/')).toBe('/')
  })

  it('blocks reserved system paths including /_r and /_d while keeping /t, /r, /d, /_t usable', () => {
    expect(isReservedPath('/admin')).toBe(true)
    expect(isReservedPath('/admin/routes')).toBe(true)
    expect(isReservedPath('/API/domains')).toBe(true)
    expect(isReservedPath('/_nuxt/entry.js')).toBe(true)
    expect(isReservedPath('/_redirects')).toBe(true)
    expect(isReservedPath('/cdn-cgi/access/certs')).toBe(true)
    expect(isReservedPath('/_r')).toBe(true)
    expect(isReservedPath('/_r/gh')).toBe(true)
    expect(isReservedPath('/_d')).toBe(true)
    expect(isReservedPath('/_d/cf')).toBe(true)

    expect(isReservedPath('/gh')).toBe(false)
    expect(isReservedPath('/administrator')).toBe(false)
    expect(isReservedPath('/t')).toBe(false)
    expect(isReservedPath('/r')).toBe(false)
    expect(isReservedPath('/d')).toBe(false)
    expect(isReservedPath('/_t')).toBe(false)
    expect(isReservedPath('/_t/promo')).toBe(false)
  })

  it('classifies trackable static sources accurately for Scheme A <source>.html emission', () => {
    expect(isTrackableStaticSource('/gh')).toBe(true)
    expect(isTrackableStaticSource('/promo/2026')).toBe(true)
    expect(isTrackableStaticSource('/_t')).toBe(true)

    expect(isTrackableStaticSource('/')).toBe(false)
    expect(isTrackableStaticSource('/go/*')).toBe(false)
    expect(isTrackableStaticSource('/p/:id')).toBe(false)
    expect(isTrackableStaticSource('/page.html')).toBe(false)
    expect(isTrackableStaticSource('/index')).toBe(false)
    expect(isTrackableStaticSource('/docs/index')).toBe(false)
  })
})

describe('generateRedirectsFile (Scheme A & custom 301/302/307/308 status codes)', () => {
  it('sorts static rules strictly before dynamic splat/placeholder rules and warns for 301 & 308', () => {
    const result = generateRedirectsFile(
      [
        makeRule({ source: '/go/*', target: 'https://github.com/:splat', status: 302 }),
        makeRule({ source: '/gh', target: 'https://github.com/shedya/Redirector', status: 302 }),
        makeRule({ source: '/p/:id', target: 'https://example.com/posts/:id', status: 307 }),
        makeRule({ source: '/docs', target: 'https://developers.cloudflare.com', status: 301 }),
        makeRule({ source: '/brand', target: 'https://brand.example.com', status: 308 }),
        makeRule({ source: '/legacy/*', target: 'https://old.example.com/:splat', status: 308 }),
      ],
      { domain: 'go.example.com', cardSlugs: ['links'] },
    )

    expect(result.errors).toEqual([])
    expect(result.staticCount).toBe(3)
    expect(result.dynamicCount).toBe(3)
    expect(result.hasRawFallbackRule).toBe(false)
    // Permanent redirect warnings emitted for /docs (301), /brand (308), and /legacy/* (308)
    expect(result.warnings.filter(w => w.includes('301'))).toHaveLength(1)
    expect(result.warnings.filter(w => w.includes('308'))).toHaveLength(2)

    const lines = result.content.split('\n').filter(l => l && !l.startsWith('#'))
    expect(lines).toEqual([
      '/gh https://github.com/shedya/Redirector 302',
      '/docs https://developers.cloudflare.com 301',
      '/brand https://brand.example.com 308',
      '/go/* https://github.com/:splat 302',
      '/p/:id https://example.com/posts/:id 307',
      '/legacy/* https://old.example.com/:splat 308',
    ])
  })

  it('supports custom 301/302/307/308 status codes on homeMode="redirect"', () => {
    for (const status of [301, 302, 307, 308] as const) {
      const res = generateRedirectsFile([], {
        domain: 'go.example.com',
        cardSlugs: [],
        homeMode: 'redirect',
        homeRedirectUrl: 'https://main.example.com',
        homeRedirectStatus: status,
      })

      expect(res.errors).toEqual([])
      expect(res.staticCount).toBe(1)
      expect(res.content).toContain(`/ https://main.example.com ${status}`)
      const hasPermanentWarning = res.warnings.some(w => w.includes(`使用 ${status} 永久跳转`))
      expect(hasPermanentWarning).toBe(status === 301 || status === 308)
    }
  })

  it('implements Scheme A: emits /_r/<source> + <source>.html + single /_r/* /_d/:splat 307 fallback', () => {
    const res = generateRedirectsFile(
      [
        makeRule({ source: '/gh', target: 'https://github.com/shedya/Redirector', status: 302, trackClicks: true }),
        makeRule({ source: '/pay', target: 'https://pay.example.com', status: 307, trackClicks: true }),
        makeRule({ source: '/perm', target: 'https://perm.example.com', status: 308, trackClicks: true }),
        makeRule({ source: '/cf', target: 'https://developers.cloudflare.com', status: 301, trackClicks: false }),
        makeRule({ source: '/go/*', target: 'https://github.com/:splat', status: 302, trackClicks: false }),
      ],
      {
        domain: 'go.example.com',
        cardSlugs: ['links'],
        analytics: resolveDomainAnalytics({ posthog: { apiKey: 'phc_ok', apiHost: 'https://us.i.posthog.com' } }),
      },
    )

    expect(res.errors).toEqual([])
    expect(res.hasRawFallbackRule).toBe(true)
    expect(res.trackedRoutes).toEqual([
      {
        source: '/gh',
        rawRedirectPath: '/_r/gh',
        outputFile: '/gh.html',
        target: 'https://github.com/shedya/Redirector',
        status: 302,
      },
      {
        source: '/pay',
        rawRedirectPath: '/_r/pay',
        outputFile: '/pay.html',
        target: 'https://pay.example.com',
        status: 307,
      },
      {
        source: '/perm',
        rawRedirectPath: '/_r/perm',
        outputFile: '/perm.html',
        target: 'https://perm.example.com',
        status: 308,
      },
    ])

    // Tracked routes take ONLY 1 static line at /_r/<source>, and NO /<source> line
    expect(res.content).toContain('/_r/gh https://github.com/shedya/Redirector 302')
    expect(res.content).toContain('/_r/pay https://pay.example.com 307')
    expect(res.content).toContain('/_r/perm https://perm.example.com 308')
    expect(res.content).not.toMatch(/^\/gh /m)
    expect(res.content).not.toMatch(/^\/pay /m)
    expect(res.content).not.toMatch(/^\/perm /m)

    // Untracked static route & dynamic route remain direct, plus 1 shared dynamic fallback slot
    expect(res.content).toContain('/cf https://developers.cloudflare.com 301')
    expect(res.content).toContain('/go/* https://github.com/:splat 302')
    expect(res.content).toContain('/_r/* /_d/:splat 307')
    expect(res.staticCount).toBe(4) // /cf + /_r/gh + /_r/pay + /_r/perm
    expect(res.dynamicCount).toBe(2) // /go/* + /_r/* fallback
    // Static lines strictly precede dynamic lines
    expect(res.content.indexOf('/_r/perm ')).toBeLessThan(res.content.indexOf('/go/* '))
    expect(res.content.indexOf('/go/* ')).toBeLessThan(res.content.indexOf('/_r/* /_d/:splat 307'))
    // No missing-analytics warning because PostHog is enabled
    expect(res.warnings.some(w => w.includes('尚未配置任何统计平台'))).toBe(false)
    // Permanent warnings still fire for /perm (308) and /cf (301)
    expect(res.warnings.some(w => w.includes('"/perm"') && w.includes('308'))).toBe(true)
    expect(res.warnings.some(w => w.includes('"/cf"') && w.includes('301'))).toBe(true)
  })

  it('omits /_r/* fallback slot when no tracked routes exist and warns when tracked routes have 0 analytics providers', () => {
    const noTracked = generateRedirectsFile(
      [makeRule({ source: '/cf', target: 'https://developers.cloudflare.com', trackClicks: false })],
      { domain: 'go.example.com', cardSlugs: [] },
    )
    expect(noTracked.hasRawFallbackRule).toBe(false)
    expect(noTracked.dynamicCount).toBe(0)
    expect(noTracked.content).not.toContain('/_r/* /_d/:splat 307')

    const noAnalytics = generateRedirectsFile(
      [makeRule({ source: '/gh', target: 'https://github.com/shedya/Redirector', trackClicks: true })],
      {
        domain: 'go.example.com',
        cardSlugs: [],
        analytics: createDefaultDomainAnalytics(),
      },
    )
    expect(noAnalytics.errors).toEqual([])
    expect(noAnalytics.hasRawFallbackRule).toBe(true)
    expect(noAnalytics.warnings.some(w => w.includes('尚未配置任何统计平台'))).toBe(true)
  })

  it('preserves full 2,000 static capacity across tracked + untracked routes and counts 1 dynamic fallback slot', () => {
    // Exactly 2,000 static routes (1,000 tracked + 1,000 untracked) + 99 user dynamic + 1 fallback = 100 dynamic -> valid!
    const exactMaxRules: RedirectRule[] = [
      ...Array.from({ length: 1000 }, (_, i) =>
        makeRule({ source: `/t-${i}`, target: `https://example.com/t/${i}`, trackClicks: true })),
      ...Array.from({ length: 1000 }, (_, i) =>
        makeRule({ source: `/s-${i}`, target: `https://example.com/s/${i}`, trackClicks: false })),
      ...Array.from({ length: CF_MAX_DYNAMIC_REDIRECTS - 1 }, (_, i) =>
        makeRule({ source: `/d-${i}/*`, target: `https://example.com/d/${i}/:splat` })),
    ]
    const exactRes = generateRedirectsFile(exactMaxRules, {
      domain: 'go.example.com',
      cardSlugs: [],
      webAnalyticsToken: 'cf-tok',
    })
    expect(exactRes.errors).toEqual([])
    expect(exactRes.staticCount).toBe(CF_MAX_STATIC_REDIRECTS)
    expect(exactRes.dynamicCount).toBe(CF_MAX_DYNAMIC_REDIRECTS)
    expect(exactRes.trackedRoutes).toHaveLength(1000)

    // Adding 1 more static route exceeds 2,000
    const tooManyStatic = [
      ...exactMaxRules,
      makeRule({ source: '/overflow', target: 'https://example.com/overflow', trackClicks: true }),
    ]
    const staticErr = generateRedirectsFile(tooManyStatic, { domain: 'go.example.com', cardSlugs: [] })
    expect(staticErr.errors.some(e => e.code === 'STATIC_LIMIT_EXCEEDED')).toBe(true)

    // 100 user dynamic + 1 tracked fallback = 101 dynamic -> DYNAMIC_LIMIT_EXCEEDED
    const tooManyDynWithTracked = [
      makeRule({ source: '/gh', target: 'https://github.com/shedya/Redirector', trackClicks: true }),
      ...Array.from({ length: CF_MAX_DYNAMIC_REDIRECTS }, (_, i) =>
        makeRule({ source: `/d-${i}/*`, target: `https://example.com/d/${i}/:splat` })),
    ]
    const dynErr = generateRedirectsFile(tooManyDynWithTracked, { domain: 'go.example.com', cardSlugs: [] })
    expect(dynErr.errors.some(e => e.code === 'DYNAMIC_LIMIT_EXCEEDED')).toBe(true)
  })

  it('detects card slug collisions, duplicate sources, disabled/expired rules, and unsafe targets', () => {
    const now = new Date('2026-12-11T12:00:00.000Z')
    const collisions = generateRedirectsFile(
      [
        makeRule({ source: '/links', target: 'https://example.com/hijack' }),
        makeRule({ source: '/gh', target: 'https://github.com/a' }),
        makeRule({ source: '/GH/', target: 'https://github.com/b' }),
        makeRule({ source: '/xss', target: 'javascript:alert(1)' }),
        makeRule({ source: '/inject', target: 'https://ok.com\n/evil https://bad.com 302' }),
        makeRule({ source: '/expired', target: 'https://example.com/old', expiresAt: '2026-12-10T00:00:00.000Z' }),
        makeRule({ source: '/off', target: 'https://example.com/off', enabled: false }),
      ],
      { domain: 'go.example.com', cardSlugs: ['links'], now },
    )

    expect(collisions.errors.map(e => e.code)).toContain('CARD_COLLISION')
    expect(collisions.errors.map(e => e.code)).toContain('DUPLICATE_SOURCE')
    expect(collisions.errors.filter(e => e.code === 'INVALID_TARGET')).toHaveLength(2)
    expect(collisions.skippedDisabledCount).toBe(1)
    expect(collisions.skippedExpiredCount).toBe(1)
  })
})

describe('buildCloudflareTrackingRewriteRules (Scheme A Free 2-rule set)', () => {
  it('emits both Free URL Rewrite rules including wildcard_replace for /_d/* -> /${1}', () => {
    const config = buildCloudflareTrackingRewriteRules('GO.Example.COM ')
    expect(config.rules).toHaveLength(2)

    const [rule1, rule2] = config.rules
    expect(rule1?.id).toBe('non-browser-raw')
    expect(rule1?.step).toBe(1)
    expect(rule1?.filterExpression).toContain('http.host eq "go.example.com"')
    expect(rule1?.filterExpression).toContain('not starts_with(http.request.uri.path, "/_r/")')
    expect(rule1?.filterExpression).toContain('not starts_with(http.request.uri.path, "/_d/")')
    expect(rule1?.filterExpression).toContain('sec-fetch-mode')
    expect(rule1?.filterExpression).toContain('not lower(http.user_agent) contains "curl"')
    expect(rule1?.rewritePathExpression).toBe('concat("/_r", http.request.uri.path)')
    expect(rule1?.queryStrategy).toBe('preserve')

    expect(rule2?.id).toBe('strip-direct-pass')
    expect(rule2?.step).toBe(2)
    expect(rule2?.filterExpression).toBe('http.host eq "go.example.com" and starts_with(http.request.uri.path, "/_d/")')
    expect(rule2?.rewritePathExpression).toBe('wildcard_replace(http.request.uri.path, r"/_d/*", r"/${1}")')
    expect(rule2?.queryStrategy).toBe('preserve')
  })
})

describe('multi-provider analytics schema, helpers & tracking HTML', () => {
  it('validates provider fields and trims trailing slash on posthog.apiHost', () => {
    const parsed = domainAnalyticsSchema.parse({
      cloudflare: { token: 'cf-1' },
      posthog: { apiKey: 'phc_123', apiHost: 'https://eu.i.posthog.com///' },
      umami: { websiteId: 'site-1', scriptUrl: 'https://cloud.umami.is/script.js' },
      plausible: { domain: 'go.example.com', scriptUrl: 'https://plausible.io/js/script.js' },
      ga4: { measurementId: 'G-TEST12345' },
      customBeacon: { endpointUrl: 'https://collector.example.com/events' },
    })
    expect(parsed.posthog.apiHost).toBe('https://eu.i.posthog.com')

    expect(domainAnalyticsSchema.safeParse({
      posthog: { apiKey: 'phc_123', apiHost: 'javascript:alert(1)' },
    }).success).toBe(false)
    expect(domainAnalyticsSchema.safeParse({
      umami: { websiteId: 'site-1', scriptUrl: 'ftp://invalid.host/s.js' },
    }).success).toBe(false)
    expect(domainAnalyticsSchema.safeParse({
      plausible: { domain: 'go.example.com', scriptUrl: 'not-a-url' },
    }).success).toBe(false)
    expect(domainAnalyticsSchema.safeParse({
      ga4: { measurementId: 'UA-12345-1' },
    }).success).toBe(false)
    expect(domainAnalyticsSchema.safeParse({
      customBeacon: { endpointUrl: 'javascript:void(0)' },
    }).success).toBe(false)
  })

  it('resolves legacy webAnalyticsToken, lists enabled providers, and builds Nuxt useHead scripts', () => {
    const resolved = resolveDomainAnalytics(null, ' legacy-cf-token ')
    expect(resolved.cloudflare.token).toBe('legacy-cf-token')
    expect(hasAnyAnalyticsProvider(null, 'legacy-cf-token')).toBe(true)
    expect(listEnabledAnalyticsProviders(null, 'legacy-cf-token')).toEqual([
      { id: 'cloudflare', label: 'Cloudflare' },
    ])
    expect(hasAnyAnalyticsProvider(createDefaultDomainAnalytics())).toBe(false)

    const full = makeFullAnalytics()
    expect(listEnabledAnalyticsProviders(full).map(p => p.id)).toEqual([
      'cloudflare',
      'posthog',
      'umami',
      'plausible',
      'ga4',
      'customBeacon',
    ])

    // buildAnalyticsHeadScripts emits script-based providers (Cloudflare, Umami, Plausible, GA4)
    const scripts = buildAnalyticsHeadScripts(full, 'fallback.example.com')
    expect(scripts).toHaveLength(5) // CF + Umami + Plausible + GA4 src + GA4 inline init
    expect(scripts.find(s => s.key === 'analytics-cloudflare')).toMatchObject({
      src: 'https://static.cloudflareinsights.com/beacon.min.js',
      defer: true,
      'data-cf-beacon': JSON.stringify({ token: 'cf-tok-123' }),
    })
    expect(scripts.find(s => s.key === 'analytics-umami')).toMatchObject({
      src: 'https://analytics.example.com/script.js',
      defer: true,
      'data-website-id': 'umami-site-456',
    })
    expect(scripts.find(s => s.key === 'analytics-plausible')).toMatchObject({
      src: 'https://plausible.example.com/js/script.js',
      defer: true,
      'data-domain': 'go.example.com',
    })
    expect(scripts.find(s => s.key === 'analytics-ga4-src')).toMatchObject({
      src: 'https://www.googletagmanager.com/gtag/js?id=G-ABCD123456',
      async: true,
    })
    const ga4Init = scripts.find(s => s.key === 'analytics-ga4-init')
    expect(ga4Init && 'textContent' in ga4Init ? ga4Init.textContent : '').toContain('gtag(\'config\',"G-ABCD123456")')
  })

  it('generates multi-provider tracking HTML with valid JS, all 6 providers, and strict XSS escaping', () => {
    const html = generateTrackingRedirectHtml({
      source: '/gh',
      target: 'https://example.com/?a=1&b="><script>alert(1)</script>',
      domain: 'go.example.com',
      analytics: makeFullAnalytics(),
    })

    // External scripts (4 providers marked data-r-wa="1")
    expect(html).toContain('static.cloudflareinsights.com/beacon.min.js')
    expect(html).toContain('cf-tok-123')
    expect(html).toContain('https://analytics.example.com/script.js')
    expect(html).toContain('data-website-id="umami-site-456"')
    expect(html).toContain('https://plausible.example.com/js/script.js')
    expect(html).toContain('data-domain="go.example.com"')
    expect(html).toContain('https://www.googletagmanager.com/gtag/js?id=G-ABCD123456')
    expect(html).toContain('shortlink_click')

    // Zero-SDK PostHog /i/v0/e/ beacon + $process_person_profile:false + Custom Beacon
    expect(html).toContain('https://eu.i.posthog.com/i/v0/e/')
    expect(html).toContain('phc_demo_123')
    expect(html).toContain('$process_person_profile:false')
    expect(html).toContain('https://collector.example.com/ingest')
    expect(html).toContain('navigator.sendBeacon')
    expect(html).toContain('keepalive:true')

    // Script-based capped 450ms timing + 120ms settle + noscript fallback
    expect(html).toContain('setTimeout(go,120)')
    expect(html).toContain('setTimeout(go,450)')
    expect(html).toContain('window.location.replace(target)')
    expect(html).toContain('<noscript><meta http-equiv="refresh"')

    // Strict XSS escaping: no raw closing script tag or attribute breakout
    expect(html).not.toContain('"><script>alert(1)</script>')
    expect(html).toContain('\\u003c/script\\u003e')
    expect(html).toContain('&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;')

    // Every inline <script> parses cleanly as valid JS
    const inlineScripts = extractInlineScripts(html)
    expect(inlineScripts.length).toBeGreaterThanOrEqual(2)
    for (const code of inlineScripts) {
      expect(() => new Function(code)).not.toThrow()
    }
  })

  it('uses fast 80ms redirect timing for beacon-only providers and immediate go() for 0 providers', () => {
    const beaconOnlyHtml = generateTrackingRedirectHtml({
      source: '/ph',
      target: 'https://github.com/shedya/Redirector',
      domain: 'go.example.com',
      analytics: resolveDomainAnalytics({
        posthog: { apiKey: 'phc_fast_123', apiHost: 'https://us.i.posthog.com' },
      }),
    })
    expect(beaconOnlyHtml).toContain('https://us.i.posthog.com/i/v0/e/')
    expect(beaconOnlyHtml).toContain('$process_person_profile:false')
    expect(beaconOnlyHtml).toContain('setTimeout(go,80);')
    expect(beaconOnlyHtml).not.toContain('setTimeout(go,450);')
    expect(beaconOnlyHtml).not.toContain('data-r-wa="1"')
    for (const code of extractInlineScripts(beaconOnlyHtml)) {
      expect(() => new Function(code)).not.toThrow()
    }

    const zeroProviderHtml = generateTrackingRedirectHtml({
      source: '/bare',
      target: 'https://github.com/shedya/Redirector',
      domain: 'go.example.com',
      analytics: createDefaultDomainAnalytics(),
    })
    expect(zeroProviderHtml).toContain('\ngo();\n')
    expect(zeroProviderHtml).not.toContain('setTimeout(go,80);')
    expect(zeroProviderHtml).not.toContain('setTimeout(go,450);')
    for (const code of extractInlineScripts(zeroProviderHtml)) {
      expect(() => new Function(code)).not.toThrow()
    }
  })

  it('generates RFC 9562 UUIDv7 values with embedded Unix ms timestamps and detects custom PostHog hosts', () => {
    const fixedTs = 0x019a0ccb408c
    const u1 = generateUuidV7(fixedTs)
    const u2 = generateUuidV7(fixedTs + 500)
    expect(isValidUuidV7(u1)).toBe(true)
    expect(isValidUuidV7(u2)).toBe(true)
    expect(u1.slice(0, 13)).toBe('019a0ccb-408c')
    expect(u1.charAt(14)).toBe('7')
    expect(['8', '9', 'a', 'b']).toContain(u1.charAt(19))
    const parsedTs = Number.parseInt(u1.slice(0, 8) + u1.slice(9, 13), 16)
    expect(parsedTs).toBe(fixedTs)
    expect(u1).not.toBe(u2)

    expect(isCustomPostHogHost('https://us.i.posthog.com')).toBe(false)
    expect(isCustomPostHogHost('https://eu.i.posthog.com/')).toBe(false)
    expect(isCustomPostHogHost('https://analytics.my-site.com')).toBe(true)
  })

  it('dispatches PostHog Web Analytics events with UUIDv7 $session_id/$window_id, UA/UTM props, $pageleave, and Custom Beacon', async () => {
    const localMap = new Map<string, string>()
    const sessionMap = new Map<string, string>()
    const sentBeacons: Array<{ url: string, data: unknown }> = []
    const fetchCalls: Array<{ url: string, init: Record<string, unknown> }> = []

    const originalWindow = (globalThis as Record<string, unknown>).window
    const mockSendBeacon = vi.fn((url: string, data: unknown) => {
      sentBeacons.push({ url, data })
      return true
    })

    const mockFetch = vi.fn(async (url: string, init: Record<string, unknown>) => {
      fetchCalls.push({ url, init })
      return new Response(null, { status: 200 })
    })

    try {
      ;(globalThis as Record<string, unknown>).window = {
        location: {
          href: 'https://go.example.com/links?utm_source=spotify&utm_campaign=launch',
          host: 'go.example.com',
          pathname: '/links',
          search: '?utm_source=spotify&utm_campaign=launch',
        },
        document: {
          referrer: 'https://news.ycombinator.com/item?id=1',
          title: 'My Links',
        },
        screen: { width: 1440, height: 900 },
        innerWidth: 1280,
        innerHeight: 720,
        localStorage: {
          getItem: (k: string) => localMap.get(k) ?? null,
          setItem: (k: string, v: string) => { localMap.set(k, v) },
        },
        sessionStorage: {
          getItem: (k: string) => sessionMap.get(k) ?? null,
          setItem: (k: string, v: string) => { sessionMap.set(k, v) },
        },
        navigator: {
          userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          sendBeacon: mockSendBeacon,
        },
        fetch: mockFetch,
      }

      const analytics = makeFullAnalytics()
      sendClientAnalyticsBeacon(analytics, {
        event: 'card_view',
        domain: 'go.example.com',
        path: '/links',
        cardSlug: 'links',
      })

      // PostHog uses CORS-simple keepalive fetch (credentials: 'omit'); Custom Beacon uses sendBeacon
      expect(mockFetch).toHaveBeenCalledTimes(1)
      expect(mockSendBeacon).toHaveBeenCalledTimes(1)
      expect(fetchCalls[0]?.url).toBe('https://eu.i.posthog.com/i/v0/e/')
      expect(fetchCalls[0]?.init.keepalive).toBe(true)
      expect(fetchCalls[0]?.init.credentials).toBe('omit')
      expect(sentBeacons[0]?.url).toBe('https://collector.example.com/ingest')

      const phPayload = JSON.parse(String(fetchCalls[0]?.init.body))
      expect(phPayload.api_key).toBe('phc_demo_123')
      expect(phPayload.event).toBe('$pageview')
      expect(isValidUuidV7(phPayload.distinct_id)).toBe(true)
      expect(isValidUuidV7(phPayload.uuid)).toBe(true)
      expect(isValidUuidV7(phPayload.properties.$session_id)).toBe(true)
      expect(isValidUuidV7(phPayload.properties.$window_id)).toBe(true)
      expect(localMap.get('__redirector_anon_id')).toBe(phPayload.distinct_id)

      // UUIDv7 session timestamp MUST be <= event timestamp (PostHog Sessions requirement)
      const sidTs = Number.parseInt(
        phPayload.properties.$session_id.slice(0, 8) + phPayload.properties.$session_id.slice(9, 13),
        16,
      )
      expect(sidTs).toBeLessThanOrEqual(Date.parse(phPayload.timestamp))

      expect(phPayload.properties.$process_person_profile).toBe(false)
      expect(phPayload.properties.$lib).toBe('web')
      expect(phPayload.properties.$referring_domain).toBe('news.ycombinator.com')
      expect(phPayload.properties.$browser).toBe('Chrome')
      expect(phPayload.properties.$os).toBe('Mac OS X')
      expect(phPayload.properties.$device_type).toBe('Desktop')
      expect(phPayload.properties.utm_source).toBe('spotify')
      expect(phPayload.properties.utm_campaign).toBe('launch')
      expect(phPayload.properties.$screen_width).toBe(1440)
      expect(phPayload.properties.$viewport_width).toBe(1280)
      expect(phPayload.properties.title).toBe('My Links')
      expect(phPayload.properties.card_slug).toBe('links')

      // Subsequent click event reuses the exact same distinct_id, $session_id, and $window_id
      sendClientAnalyticsBeacon(analytics, {
        event: 'card_link_click',
        domain: 'go.example.com',
        path: '/links',
        cardSlug: 'links',
        targetUrl: 'https://github.com/shedya/Redirector',
        linkTitle: 'GitHub',
      })

      expect(mockFetch).toHaveBeenCalledTimes(2)
      const clickPayload = JSON.parse(String(fetchCalls[1]?.init.body))
      expect(clickPayload.event).toBe('card_link_click')
      expect(clickPayload.distinct_id).toBe(phPayload.distinct_id)
      expect(clickPayload.properties.$session_id).toBe(phPayload.properties.$session_id)
      expect(clickPayload.properties.$window_id).toBe(phPayload.properties.$window_id)
      expect(clickPayload.properties.target_url).toBe('https://github.com/shedya/Redirector')

      // $pageleave dispatches via sendBeacon with $prev_pageview_duration and does not trigger customBeacon
      sendClientAnalyticsBeacon(analytics, {
        event: 'pageleave',
        domain: 'go.example.com',
        path: '/links',
        cardSlug: 'links',
        durationSeconds: 12.34,
      })

      expect(mockSendBeacon).toHaveBeenCalledTimes(3)
      const leaveBlob = sentBeacons[2]?.data as Blob
      const leavePayload = JSON.parse(await leaveBlob.text())
      expect(sentBeacons[2]?.url).toBe('https://eu.i.posthog.com/i/v0/e/')
      expect(leavePayload.event).toBe('$pageleave')
      expect(leavePayload.properties.$session_id).toBe(phPayload.properties.$session_id)
      expect(leavePayload.properties.$prev_pageview_duration).toBe(12.3)
    }
    finally {
      if (originalWindow === undefined) {
        delete (globalThis as Record<string, unknown>).window
      }
      else {
        ;(globalThis as Record<string, unknown>).window = originalWindow
      }
    }
  })

  it('executes inline PostHog scripts in static card, landing, and tracked redirect HTML and emits Web Analytics-compliant payloads', async () => {
    const customProxyAnalytics = resolveDomainAnalytics({
      posthog: { apiKey: 'phc_runtime_test', apiHost: 'https://ph.custom-proxy.example' },
    })

    const card = cardConfigSchema.parse({
      slug: 'TESTCARD',
      title: 'Runtime Analytics Card',
      analytics: { enableWebAnalytics: true },
      links: [{ id: 'l1', title: 'Spotify', url: 'https://open.spotify.com/track/1' }],
      createdAt: '2026-12-13T00:00:00.000Z',
      updatedAt: '2026-12-13T00:00:00.000Z',
    })

    const cardHtml = renderStaticCardHtml(card, {
      domain: 'vaulta.example.com',
      analytics: customProxyAnalytics,
    })
    const landingHtml = renderStaticLandingHtml(
      {
        domain: 'vaulta.example.com',
        displayName: 'Vaulta Hub',
        analytics: customProxyAnalytics,
        webAnalyticsToken: '',
      },
      [card],
    )
    const redirectHtml = generateTrackingRedirectHtml({
      source: '/go',
      target: 'https://example.org/dest',
      domain: 'vaulta.example.com',
      analytics: customProxyAnalytics,
    })

    const runHtmlScript = async (html: string, pathname: string) => {
      const scripts = extractInlineScripts(html)
      expect(scripts.length).toBeGreaterThanOrEqual(1)
      const fetched: Array<{ url: string, body: Record<string, unknown> }> = []
      const beaconed: Array<{ url: string, body: Record<string, unknown> }> = []
      const winListeners: Record<string, Array<() => void>> = {}
      const localMap = new Map<string, string>()
      const sessionMap = new Map<string, string>()

      const mockLocation = {
        href: `https://vaulta.example.com${pathname}?utm_source=ig`,
        host: 'vaulta.example.com',
        pathname,
        search: '?utm_source=ig',
        replace: vi.fn(),
      }
      const mockDocument = {
        referrer: 'https://t.co/xyz',
        title: 'Test Page Title',
        visibilityState: 'visible',
        documentElement: { lang: 'zh-CN' },
        getElementById: () => null,
        querySelectorAll: () => [],
        addEventListener: vi.fn(),
      }
      const mockNavigator = {
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
        language: 'en-US',
        languages: ['en-US'],
        sendBeacon: vi.fn((url: string, data: Blob) => {
          void data.text().then(t => beaconed.push({ url, body: JSON.parse(t) }))
          return true
        }),
      }
      const mockFetch = vi.fn(async (url: string, init: { body: string }) => {
        fetched.push({ url, body: JSON.parse(init.body) })
        return { ok: true }
      })
      const mockWindow: Record<string, unknown> = {
        location: mockLocation,
        document: mockDocument,
        navigator: mockNavigator,
        screen: { width: 390, height: 844 },
        innerWidth: 390,
        innerHeight: 664,
        crypto: globalThis.crypto,
        localStorage: {
          getItem: (k: string) => localMap.get(k) ?? null,
          setItem: (k: string, v: string) => { localMap.set(k, v) },
        },
        sessionStorage: {
          getItem: (k: string) => sessionMap.get(k) ?? null,
          setItem: (k: string, v: string) => { sessionMap.set(k, v) },
        },
        fetch: mockFetch,
        addEventListener: (ev: string, fn: () => void) => {
          winListeners[ev] = winListeners[ev] || []
          winListeners[ev]!.push(fn)
        },
      }

      const fn = new Function(
        'window',
        'document',
        'location',
        'navigator',
        'screen',
        'localStorage',
        'sessionStorage',
        'fetch',
        'crypto',
        'setTimeout',
        scripts[scripts.length - 1]!,
      )
      fn(
        mockWindow,
        mockDocument,
        mockLocation,
        mockNavigator,
        mockWindow.screen,
        mockWindow.localStorage,
        mockWindow.sessionStorage,
        mockFetch,
        globalThis.crypto,
        () => 0,
      )

      // Trigger pagehide if registered
      for (const cb of winListeners.pagehide ?? []) {
        cb()
      }
      await new Promise(resolve => setTimeout(resolve, 10))
      return { fetched, beaconed }
    }

    // 1. Static card HTML
    const cardRun = await runHtmlScript(cardHtml, '/TESTCARD/')
    expect(cardRun.fetched).toHaveLength(1)
    expect(cardRun.fetched[0]?.url).toBe('https://ph.custom-proxy.example/i/v0/e/')
    const cardProps = cardRun.fetched[0]?.body.properties as Record<string, unknown>
    expect(cardRun.fetched[0]?.body.event).toBe('$pageview')
    expect(isValidUuidV7(String(cardProps.$session_id))).toBe(true)
    expect(isValidUuidV7(String(cardProps.$window_id))).toBe(true)
    expect(cardProps.$lib).toBe('web')
    expect(cardProps.$lib_custom_api_host).toBe('https://ph.custom-proxy.example')
    expect(cardProps.$referring_domain).toBe('t.co')
    expect(cardProps.$device_type).toBe('Mobile')
    expect(cardProps.$os).toBe('iOS')
    expect(cardProps.$browser).toBe('Safari')
    expect(cardProps.utm_source).toBe('ig')
    expect(cardProps.card_slug).toBe('TESTCARD')
    expect(cardRun.beaconed).toHaveLength(1)
    expect(cardRun.beaconed[0]?.body.event).toBe('$pageleave')

    // 2. Static landing HTML (previously missing PostHog completely!)
    const landingRun = await runHtmlScript(landingHtml, '/')
    expect(landingRun.fetched).toHaveLength(1)
    expect(landingRun.fetched[0]?.body.event).toBe('$pageview')
    const landingProps = landingRun.fetched[0]?.body.properties as Record<string, unknown>
    expect(isValidUuidV7(String(landingProps.$session_id))).toBe(true)
    expect(landingProps.redirector_page).toBe('landing')
    expect(landingRun.beaconed).toHaveLength(1)
    expect(landingRun.beaconed[0]?.body.event).toBe('$pageleave')

    // 3. Tracked redirect HTML
    const redirectRun = await runHtmlScript(redirectHtml, '/go')
    expect(redirectRun.fetched).toHaveLength(1)
    expect(redirectRun.fetched[0]?.body.event).toBe('$pageview')
    const redirProps = redirectRun.fetched[0]?.body.properties as Record<string, unknown>
    expect(isValidUuidV7(String(redirProps.$session_id))).toBe(true)
    expect(redirProps.shortlink_source).toBe('/go')
    expect(redirProps.shortlink_target).toBe('https://example.org/dest')
  })
})

describe('generateHeadersFile', () => {
  it('emits detach directives (! Cache-Control) to avoid CF header stacking and protects workers.dev SEO', () => {
    const res = generateHeadersFile({
      domain: 'go.example.com',
      cacheMaxAgeSeconds: 120,
      enableAdmin: true,
    })

    expect(res.errors).toEqual([])
    expect(res.content).toContain('! Cache-Control')
    expect(res.content).toContain('Cache-Control: public, max-age=120, must-revalidate')
    expect(res.content).toContain('Cache-Control: public, max-age=31536000, immutable')
    expect(res.content).toContain('https://:worker.:account.workers.dev/*')
    expect(res.content).toContain('X-Robots-Tag: noindex, nofollow')
    expect(res.content).toContain('/admin/*')
  })

  it('omits /admin/* block when enableAdmin is false', () => {
    const res = generateHeadersFile({
      domain: 'go.example.com',
      cacheMaxAgeSeconds: 60,
      enableAdmin: false,
    })
    expect(res.content).not.toContain('/admin/*')
  })
})

describe('queryD1Rest & random slug utilities', () => {
  it('parses D1 REST API rows and gracefully handles fresh uninitialized DB (no such table)', async () => {
    const okFetcher = vi.fn(async () => new Response(JSON.stringify({
      success: true,
      result: [{ success: true, results: [{ domain: 'go.example.com' }] }],
    }), { status: 200 }))

    const rows = await queryD1Rest<{ domain: string }>({
      accountId: 'acc-1',
      databaseId: 'db-1',
      apiToken: 'tok-1',
      sql: 'SELECT domain FROM domains',
      fetcher: okFetcher,
    })
    expect(rows).toEqual([{ domain: 'go.example.com' }])

    const freshFetcher = vi.fn(async () => new Response(JSON.stringify({
      success: false,
      errors: [{ code: 7500, message: 'no such table: domains' }],
    }), { status: 400 }))

    const emptyRows = await queryD1Rest({
      accountId: 'acc-1',
      databaseId: 'db-1',
      apiToken: 'tok-1',
      sql: 'SELECT * FROM domains',
      fetcher: freshFetcher,
    })
    expect(emptyRows).toEqual([])
  })

  it('generates unique unambiguous random slugs and prefixed routes avoiding collisions', () => {
    const slug = generateRandomSlug({ length: 6, existing: ['links', 'about'] })
    expect(slug).toHaveLength(6)
    for (const ch of slug) {
      expect(RANDOM_SLUG_ALPHABET).toContain(ch)
    }

    const route = generateRandomRouteSource({
      length: 6,
      prefix: '/promo',
      existingSources: ['/promo/abc234'],
      cardSlugs: ['links'],
    })
    expect(route).toMatch(/^\/promo\/[a-z2-9]{6}$/)
    expect(isReservedPath(route)).toBe(false)
  })

  it('merges global default analytics with per-domain overrides cleanly', () => {
    const globalDefaults = resolveDomainAnalytics({
      cloudflare: { token: 'global-cf' },
      posthog: { apiKey: 'phc_global', apiHost: 'https://us.i.posthog.com' },
      ga4: { measurementId: 'G-GLOBAL1' },
    })
    const domainOverride = resolveDomainAnalytics({
      posthog: { apiKey: 'phc_domain', apiHost: 'https://eu.i.posthog.com' },
    })

    const merged = mergeDomainAnalytics(globalDefaults, domainOverride)
    expect(merged.cloudflare.token).toBe('global-cf')
    expect(merged.ga4.measurementId).toBe('G-GLOBAL1')
    expect(merged.posthog.apiKey).toBe('phc_domain')
    expect(merged.posthog.apiHost).toBe('https://eu.i.posthog.com')
  })

  it('auto-discovers CF_ACCOUNT_ID and CF_D1_DATABASE_ID when only CF_API_TOKEN is provided', async () => {
    const fetcher = vi.fn(async (input: string | URL | Request) => {
      const url = String(input)
      if (url.includes('/accounts?')) {
        return new Response(JSON.stringify({
          success: true,
          result: [{ id: 'acc-auto-123', name: 'Personal' }],
        }), { status: 200 })
      }
      if (url.includes('/d1/database?name=redirector-db')) {
        return new Response(JSON.stringify({
          success: true,
          result: [{ uuid: 'db-auto-456', name: 'redirector-db' }],
        }), { status: 200 })
      }
      return new Response(JSON.stringify({ success: false }), { status: 404 })
    })

    const creds = await resolveD1RestCredentials({
      env: { CF_API_TOKEN: 'tok-only-123' },
      fetcher: fetcher as unknown as typeof fetch,
    })
    expect(creds).toEqual({
      accountId: 'acc-auto-123',
      databaseId: 'db-auto-456',
      databaseName: 'redirector-db',
      apiToken: 'tok-only-123',
    })
    expect(fetcher).toHaveBeenCalledTimes(2)
  })
})
