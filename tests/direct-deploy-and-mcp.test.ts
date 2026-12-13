import { DatabaseSync } from 'node:sqlite'
import { describe, expect, it } from 'vitest'
import {
  attachWorkerCustomDomain,
  computeCloudflareAssetHash,
  deployAssetsOnlyWorker,
  resolveCfAccountId,
} from '../server/utils/cf-direct-deploy'
import type { D1DatabaseLike, D1PreparedStatementLike } from '../server/utils/cf-env'
import { D1ConfigStore } from '../server/utils/d1-store'
import {
  extractBearerToken,
  generateMcpApiToken,
  verifyMcpBearerToken,
} from '../server/utils/mcp-auth'
import {
  handleMcpJsonRpcRequest,
  MCP_PROTOCOL_VERSION,
  REDIRECTOR_MCP_TOOLS,
} from '../server/utils/mcp-server'
import { CARD_JSON_PRESETS } from '../shared/json-render/card-catalog'
import {
  cardThemeSchema,
  createDefaultCardTheme,
  sanitizeCardCustomCss,
  type CardConfig,
} from '../shared/schemas/card'
import {
  createDefaultDomainCustomPages,
  defaultWorkerNameForDomain,
  type DomainConfigRecord,
} from '../shared/schemas/domain'
import { toPublicSystemSettings } from '../shared/schemas/settings'
import { createDefaultDomainAnalytics } from '../shared/utils/analytics'
import { BRAND_LOGO_LIBRARY, renderBrandLogoSvg } from '../shared/utils/brand-logos'
import {
  buildDirectUploadSiteBundle,
  renderStaticCardHtml,
} from '../shared/utils/static-site-renderer'

type SqliteParam = string | number | bigint | Uint8Array | null

class NodeSqliteD1Adapter implements D1DatabaseLike {
  readonly sqlite = new DatabaseSync(':memory:')

  private createStmt(sql: string, bound: SqliteParam[] = []): D1PreparedStatementLike {
    const self = this
    return {
      bind(...values: unknown[]) {
        const normalized = values.map(v => (v === undefined ? null : v) as SqliteParam)
        return self.createStmt(sql, normalized)
      },
      async first<T = Record<string, unknown>>() {
        const stmt = self.sqlite.prepare(sql)
        const row = stmt.get(...bound) as T | undefined
        return row ?? null
      },
      async all<T = Record<string, unknown>>() {
        const stmt = self.sqlite.prepare(sql)
        const results = stmt.all(...bound) as T[]
        return { results, success: true }
      },
      async run() {
        const stmt = self.sqlite.prepare(sql)
        stmt.run(...bound)
        return { results: [], success: true }
      },
    }
  }

  prepare(query: string): D1PreparedStatementLike {
    return this.createStmt(query)
  }

  async batch<T = Record<string, unknown>>(statements: D1PreparedStatementLike[]) {
    this.sqlite.exec('BEGIN')
    try {
      const out = []
      for (const stmt of statements) {
        out.push(await stmt.run() as { results: T[], success: boolean })
      }
      this.sqlite.exec('COMMIT')
      return out
    }
    catch (err) {
      this.sqlite.exec('ROLLBACK')
      throw err
    }
  }
}

function makeBaseDomainConfig(overrides: Partial<DomainConfigRecord> = {}): DomainConfigRecord {
  const now = '2026-12-12T00:00:00.000Z'
  return {
    domain: 'btw.cx',
    displayName: 'BTW Links',
    workerName: '',
    cfAccountId: '',
    deployHookUrl: '',
    webAnalyticsToken: '',
    analytics: createDefaultDomainAnalytics(),
    customPages: createDefaultDomainCustomPages(),
    defaultRedirectStatus: 302,
    homeMode: 'landing',
    homeRedirectUrl: undefined,
    homeCardSlug: undefined,
    cacheMaxAgeSeconds: 60,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }
}

function makeSampleCard(overrides: Partial<CardConfig> = {}): CardConfig {
  const now = '2026-12-12T00:00:00.000Z'
  return {
    version: 1,
    slug: 'links',
    enabled: true,
    renderMode: 'standard',
    title: 'Shedya <script>alert(1)</script>',
    subtitle: '@shedya',
    bio: 'Edge tools & links',
    badge: 'Pro',
    theme: createDefaultCardTheme('glass'),
    socials: [
      { platform: 'github', url: 'https://github.com/shedya', label: 'GitHub' },
    ],
    links: [
      {
        id: 'l1',
        title: 'Redirector Repo',
        subtitle: '0 Worker quota',
        url: 'https://github.com/shedya/Redirector',
        icon: 'i-simple-icons-github',
        brandLogo: '',
        actionText: '',
        badge: 'NEW',
        highlight: true,
        enabled: true,
      },
    ],
    seo: {
      metaTitle: 'Shedya Links',
      metaDescription: 'Bio page',
      noindex: false,
    },
    analytics: {
      enableWebAnalytics: true,
    },
    footerText: 'Powered by btw.cx',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }
}

describe('static-site-renderer', () => {
  it('escapes XSS and renders both standard and json-render Bento cards with analytics', () => {
    const standardHtml = renderStaticCardHtml(makeSampleCard(), {
      domain: 'btw.cx',
      analytics: {
        ...createDefaultDomainAnalytics('cf-tok-123'),
        posthog: { apiKey: 'phc_test_key', apiHost: 'https://us.i.posthog.com' },
      },
    })

    expect(standardHtml).not.toContain('<script>alert(1)</script>')
    expect(standardHtml).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(standardHtml).toContain('static.cloudflareinsights.com/beacon.min.js')
    expect(standardHtml).toContain('https://us.i.posthog.com/i/v0/e/')
    expect(standardHtml).toContain('Redirector Repo')

    const bentoSpec = CARD_JSON_PRESETS[0]!.build({
      title: 'Bento Hub',
      subtitle: '@btw',
      domain: 'btw.cx',
    })
    const bentoHtml = renderStaticCardHtml(makeSampleCard({
      slug: 'bento',
      renderMode: 'json-render',
      theme: {
        ...createDefaultCardTheme('midnight'),
        buttonStyle: 'pill',
        layout: 'compact',
      },
      jsonSpec: bentoSpec,
    }), { domain: 'btw.cx' })

    expect(bentoHtml).toContain('Bento Hub')
    expect(bentoHtml).toContain('jr-grid')
    expect(bentoHtml).toContain('data-action="copy_text"')
  })

  it('validates and renders deep card theme appearance (bg image/blur/overlay, banner, surface, font, width, customCss)', () => {
    // Reject unsafe gradient & javascript: URL
    expect(cardThemeSchema.safeParse({
      backgroundType: 'gradient',
      backgroundGradient: 'linear-gradient(red, blue); background: url(https://evil.com)',
    }).success).toBe(false)
    expect(cardThemeSchema.safeParse({
      backgroundType: 'image',
      backgroundImageUrl: 'javascript:alert(1)',
    }).success).toBe(false)

    // Sanitize </style> breakout and @import in customCss
    const sanitized = sanitizeCardCustomCss('@import url("https://evil.com/a.css"); .redirector-card { border-width: 2px; } </style><script>alert(1)</script>')
    expect(sanitized).not.toContain('@import')
    expect(sanitized).not.toContain('</style')
    expect(sanitized).toContain('.redirector-card { border-width: 2px; }')

    // Backwards-compatible parse of legacy 3-field theme
    const legacy = cardThemeSchema.parse({ preset: 'midnight', buttonStyle: 'pill', layout: 'compact' })
    expect(legacy.backgroundType).toBe('preset')
    expect(legacy.surfaceStyle).toBe('default')
    expect(legacy.cardMaxWidth).toBe('md')

    const customTheme = cardThemeSchema.parse({
      preset: 'midnight',
      accentColor: '#ec4899',
      backgroundType: 'image',
      backgroundImageUrl: 'https://cdn.example.com/bg.jpg',
      backgroundOverlayOpacity: 55,
      backgroundBlur: 8,
      backgroundPattern: 'dots',
      bannerImageUrl: 'https://cdn.example.com/banner.jpg',
      bannerHeight: 'lg',
      avatarShape: 'rounded',
      surfaceStyle: 'frameless',
      cardMaxWidth: 'xl',
      fontFamily: 'mono',
      textAlign: 'left',
      buttonHoverEffect: 'glow',
      customCss: '.redirector-title { letter-spacing: 0.08em; } </style>',
    })

    const html = renderStaticCardHtml(makeSampleCard({ theme: customTheme }), { domain: 'btw.cx' })
    expect(html).toContain('class="redirector-card-page"')
    expect(html).toContain('class="shell redirector-card-shell"')
    expect(html).toContain('class="card redirector-card"')
    expect(html).toContain('https://cdn.example.com/bg.jpg')
    expect(html).toContain('filter:blur(8px)')
    expect(html).toContain('rgba(0,0,0,0.55)')
    expect(html).toContain('class="bg-pattern"')
    expect(html).toContain('class="card-banner redirector-banner is-frameless"')
    expect(html).toContain('https://cdn.example.com/banner.jpg')
    expect(html).toContain('height:196px')
    expect(html).toContain('border-radius:20px')
    expect(html).toContain('max-width:760px')
    expect(html).toContain('ui-monospace')
    expect(html).toContain('profile-align-left')
    expect(html).toContain('filter:brightness(1.05)')
    expect(html).toContain('.redirector-title { letter-spacing: 0.08em; }')
    expect(html).not.toContain('</style>\n</style>')
  })

  it('renders Linkfire-style Smart Link layout with cover-blur backdrop, HTML5 audio preview player, brand SVGs, and custom CTA labels', () => {
    const smartCard = makeSampleCard({
      slug: 'kissntell',
      title: 'aespa\nKISS N TELL\nEnglish Version',
      subtitle: '选择音乐服务',
      avatarUrl: 'https://cdn.example.com/cover.jpg',
      audioPreview: {
        url: 'https://cdn.example.com/preview.mp3',
        artist: 'aespa',
        title: 'KISS N TELL...',
      },
      theme: cardThemeSchema.parse({
        preset: 'minimal',
        layout: 'smartlink',
        backgroundType: 'cover-blur',
        avatarShape: 'rounded',
      }),
      links: [
        {
          id: 'am',
          title: 'Apple Music',
          subtitle: '',
          url: 'https://music.apple.com/track/1',
          icon: 'i-simple-icons-applemusic',
          brandLogo: '',
          actionText: '播放',
          badge: '',
          highlight: false,
          enabled: true,
        },
        {
          id: 'it',
          title: 'iTunes Store',
          subtitle: '',
          url: 'https://music.apple.com/buy/1',
          icon: 'i-simple-icons-itunes',
          brandLogo: '',
          actionText: '下载',
          badge: '',
          highlight: false,
          enabled: true,
        },
        {
          id: 'sp',
          title: 'Spotify',
          subtitle: '',
          url: 'https://open.spotify.com/track/1',
          icon: 'i-simple-icons-spotify',
          brandLogo: 'spotify',
          logoUrl: 'https://cdn.example.com/spotify-wordmark.svg',
          actionText: '播放',
          badge: '',
          highlight: false,
          enabled: true,
        },
      ],
      footerText: 'This page may contain affiliate links.',
    })

    const html = renderStaticCardHtml(smartCard, { domain: 'btw.cx' })
    expect(html).toContain('class="shell sl-shell redirector-card-shell"')
    expect(html).toContain('https://cdn.example.com/cover.jpg')
    expect(html).toContain('filter:blur(36px) saturate(1.22)')
    expect(html).toContain('<audio id="r-audio" src="https://cdn.example.com/preview.mp3"')
    expect(html).toContain('id="r-audio-btn"')
    expect(html).toContain('id="r-audio-bar"')
    expect(html).toContain('id="r-audio-time"')
    expect(html).toContain('style="color:#fa243c"')
    expect(html).toContain('class="sl-logo" src="https://cdn.example.com/spotify-wordmark.svg"')
    expect(html).toContain('>播放</span>')
    expect(html).toContain('>下载</span>')
    expect(html).toContain('getElementById("r-audio")')
  })

  it('renders self-maintained horizontal brandLogo SVGs with light/dark adaptation and respects logoUrl override', () => {
    expect(BRAND_LOGO_LIBRARY.length).toBeGreaterThanOrEqual(13)

    // Light & dark contrast switching
    const appleLight = renderBrandLogoSvg('apple-music', false)
    const tidalDark = renderBrandLogoSvg('tidal', true)
    expect(appleLight).toContain('aria-label="Apple Music"')
    expect(appleLight).toContain('fill="#09090b"')
    expect(tidalDark).toContain('aria-label="TIDAL"')
    expect(tidalDark).toContain('fill="#ffffff"')

    // Unknown or XSS strings must never produce markup
    expect(renderBrandLogoSvg('<script>alert(1)</script>', false)).toBeNull()
    expect(renderBrandLogoSvg('non-existent-brand', true)).toBeNull()

    const card = makeSampleCard({
      slug: 'wordmarks',
      theme: cardThemeSchema.parse({
        preset: 'minimal',
        layout: 'smartlink',
        backgroundType: 'cover-blur',
      }),
      links: [
        {
          id: 'w1',
          title: 'Apple Music',
          subtitle: '',
          url: 'https://music.apple.com',
          icon: 'i-simple-icons-applemusic',
          brandLogo: 'apple-music',
          actionText: '',
          badge: '',
          highlight: false,
          enabled: true,
        },
        {
          id: 'w2',
          title: 'Deezer',
          subtitle: '',
          url: 'https://deezer.com',
          icon: 'i-simple-icons-deezer',
          brandLogo: 'deezer',
          actionText: '',
          badge: '',
          highlight: false,
          enabled: true,
        },
        {
          id: 'w3',
          title: 'LISTEN',
          subtitle: '',
          url: 'https://example.com/remix',
          icon: 'i-lucide-headphones',
          brandLogo: 'listen',
          actionText: 'REMIX',
          badge: '',
          highlight: false,
          enabled: true,
        },
        {
          id: 'w4',
          title: 'Newsletter',
          subtitle: '',
          url: 'mailto:hello@example.com',
          icon: 'i-lucide-mail',
          brandLogo: 'newsletter',
          actionText: '',
          badge: '',
          highlight: false,
          enabled: true,
        },
        {
          id: 'w5',
          title: 'Custom Override',
          subtitle: '',
          url: 'https://open.spotify.com',
          icon: 'i-simple-icons-spotify',
          brandLogo: 'spotify',
          logoUrl: 'https://cdn.example.com/custom-logo.png',
          actionText: '播放',
          badge: '',
          highlight: false,
          enabled: true,
        },
      ],
    })

    const html = renderStaticCardHtml(card, { domain: 'btw.cx' })
    expect(html).toContain('class="sl-brand-svg"')
    expect(html).toContain('aria-label="Apple Music"')
    expect(html).toContain('aria-label="DEEZER"')
    expect(html).toContain('aria-label="LISTEN"')
    expect(html).toContain('>REMIX</span>')
    expect(html).toContain('aria-label="Newsletter"')
    // Default actionText from BRAND_LOGO_LIBRARY ('Join') kicks in when actionText is empty
    expect(html).toContain('>Join</span>')
    // Custom logoUrl overrides built-in brandLogo 'spotify'
    expect(html).toContain('class="sl-logo" src="https://cdn.example.com/custom-logo.png"')
    expect(html).not.toContain('aria-label="Spotify"')
  })

  it('renders Smart Link MediaHero + ServiceList + ServiceRow inside json-render mode with auto cover-blur and audio player', () => {
    const jsonCard = makeSampleCard({
      slug: 'jr-release',
      renderMode: 'json-render',
      avatarUrl: undefined,
      theme: cardThemeSchema.parse({
        preset: 'minimal',
        surfaceStyle: 'frameless',
        backgroundType: 'preset',
      }),
      jsonSpec: {
        root: 'root',
        elements: {
          root: { type: 'Stack', props: { direction: 'vertical', gap: 'md', align: 'stretch' }, children: ['hero', 'services'] },
          hero: {
            type: 'MediaHero',
            props: {
              coverUrl: 'https://cdn.example.com/jr-cover.jpg',
              title: 'Release One',
              subtitle: '选择收听平台',
              audioUrl: 'https://cdn.example.com/jr-clip.mp3',
              audioArtist: 'Artist',
              audioTitle: 'Clip',
              align: 'center',
            },
            children: [],
          },
          services: {
            type: 'ServiceList',
            props: { variant: 'card' },
            children: ['s1', 's2'],
          },
          s1: {
            type: 'ServiceRow',
            props: { title: 'Apple Music', url: 'https://music.apple.com', brandLogo: 'apple-music', actionText: '播放' },
            children: [],
          },
          s2: {
            type: 'ServiceRow',
            props: { title: 'TIDAL', url: 'https://tidal.com', brandLogo: 'tidal', actionText: '播放' },
            children: [],
          },
        },
      },
    })

    const html = renderStaticCardHtml(jsonCard, { domain: 'btw.cx' })
    expect(html).toContain('class="jr-media-hero"')
    expect(html).toContain('class="jr-service-list jr-sl-card"')
    expect(html).toContain('https://cdn.example.com/jr-cover.jpg')
    expect(html).toContain('filter:blur(36px) saturate(1.22)')
    expect(html).toContain('data-r-audio-box="1"')
    expect(html).toContain('https://cdn.example.com/jr-clip.mp3')
    expect(html).toContain('aria-label="Apple Music"')
    expect(html).toContain('aria-label="TIDAL"')
    expect(html).toContain('querySelectorAll("[data-r-audio-box]")')
  })

  it('builds Direct Upload bundles correctly for all 5 homeModes and customPages copy', () => {
    const card = makeSampleCard()

    // 1. landing with customPages (custom 404 mode)
    const landing = buildDirectUploadSiteBundle({
      domainConfig: makeBaseDomainConfig({
        homeMode: 'landing',
        customPages: {
          landingTitle: '自定义着陆页标题',
          landingDescription: '自定义着陆页简介内容',
          notFoundMode: 'custom',
          notFoundTitle: '自定义 404 标题',
          notFoundDescription: '自定义 404 描述',
          notFoundShowHomeLink: false,
        },
      }),
      routes: [],
      cards: [card],
    })
    const landingIdx = landing.files.find(f => f.path === '/index.html')
    const landing404 = landing.files.find(f => f.path === '/404.html')
    expect(landingIdx?.content).toContain('自定义着陆页标题')
    expect(landingIdx?.content).toContain('自定义着陆页简介内容')
    expect(landing404?.content).toContain('自定义 404 标题')
    expect(landing404?.content).not.toContain('返回首页')

    // 2. blank mode
    const blank = buildDirectUploadSiteBundle({
      domainConfig: makeBaseDomainConfig({ homeMode: 'blank' }),
      routes: [],
      cards: [],
    })
    const blankIdx = blank.files.find(f => f.path === '/index.html')
    expect(blankIdx?.content).toContain('noindex,nofollow')
    expect(blankIdx?.content).toContain('<body></body>')

    // 3. 404 mode omits /index.html and emits pure blank /404.html by default (HTTP 404 + blank page)
    const mode404 = buildDirectUploadSiteBundle({
      domainConfig: makeBaseDomainConfig({ homeMode: '404' }),
      routes: [],
      cards: [],
    })
    expect(mode404.files.some(f => f.path === '/index.html')).toBe(false)
    expect(mode404.files.some(f => f.path === '/404.html')).toBe(true)
    expect(mode404.files.find(f => f.path === '/404.html')?.content).toContain('<body></body>')
    expect(mode404.files.find(f => f.path === '/404.html')?.content).not.toContain('链接不存在或已失效')

    // 4. redirect mode omits /index.html and emits root rule in _redirects
    const modeRedirect = buildDirectUploadSiteBundle({
      domainConfig: makeBaseDomainConfig({
        homeMode: 'redirect',
        homeRedirectUrl: 'https://example.org',
        defaultRedirectStatus: 307,
      }),
      routes: [],
      cards: [],
    })
    expect(modeRedirect.files.some(f => f.path === '/index.html')).toBe(false)
    expect(modeRedirect.redirectsContent).toContain('/ https://example.org 307')

    // 5. card mode renders card at /index.html AND /{slug}/index.html
    const modeCard = buildDirectUploadSiteBundle({
      domainConfig: makeBaseDomainConfig({
        homeMode: 'card',
        homeCardSlug: 'links',
      }),
      routes: [],
      cards: [card],
    })
    expect(modeCard.files.find(f => f.path === '/index.html')?.content).toContain('Redirector Repo')
    expect(modeCard.files.find(f => f.path === '/links/index.html')?.content).toContain('Redirector Repo')
  })
})

describe('cf-direct-deploy (Pure Assets-Only Worker)', () => {
  it('computes 32-hex Cloudflare asset hash and runs 3-phase Direct Upload with zero JS main_module', async () => {
    const sampleBytes = new TextEncoder().encode('<h1>hello</h1>')
    const hashed = await computeCloudflareAssetHash(sampleBytes, '/index.html')
    expect(hashed.hash).toMatch(/^[a-f0-9]{32}$/)
    expect(hashed.size).toBe(sampleBytes.byteLength)

    const calls: Array<{ url: string, method: string, auth: string, body: unknown }> = []
    let capturedMetadata: Record<string, unknown> | null = null

    const mockFetch: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString()
      const method = init?.method || 'GET'
      const headers = new Headers(init?.headers)
      const auth = headers.get('Authorization') || ''
      calls.push({ url, method, auth, body: init?.body })

      if (url.endsWith('/assets-upload-session')) {
        const parsed = JSON.parse(String(init?.body)) as { manifest: Record<string, { hash: string }> }
        // CRITICAL: _redirects and _headers must NOT be in the manifest
        expect(parsed.manifest['/_redirects']).toBeUndefined()
        expect(parsed.manifest['/_headers']).toBeUndefined()
        const hashes = Object.values(parsed.manifest).map(v => v.hash)
        return new Response(JSON.stringify({
          success: true,
          result: { jwt: 'upload-jwt-1', buckets: [hashes] },
        }), { status: 200 })
      }

      if (url.includes('/workers/assets/upload?base64=true')) {
        return new Response(JSON.stringify({
          success: true,
          result: { jwt: 'completion-jwt-2' },
        }), { status: 201 })
      }

      if (method === 'PUT' && url.includes('/workers/scripts/redirector-btw-cx')) {
        const form = init?.body as FormData
        const metaFile = form.get('metadata') as File
        capturedMetadata = JSON.parse(await metaFile.text()) as Record<string, unknown>
        // Must have NO JS script entry
        expect(form.get('index.mjs')).toBeNull()
        return new Response(JSON.stringify({ success: true, result: { id: 'redirector-btw-cx' } }), { status: 200 })
      }

      return new Response(JSON.stringify({ success: false }), { status: 404 })
    }

    const result = await deployAssetsOnlyWorker({
      apiToken: 'cf-api-secret',
      accountId: 'acc-123',
      workerName: defaultWorkerNameForDomain('btw.cx'),
      files: [
        { path: '/index.html', content: '<h1>hello</h1>', contentType: 'text/html; charset=utf-8' },
        { path: '/404.html', content: '<h1>404</h1>', contentType: 'text/html; charset=utf-8' },
        // Even if accidentally passed, deployer must exclude /_redirects from manifest
        { path: '/_redirects', content: '/gh https://github.com 302', contentType: 'text/plain' },
      ],
      redirectsContent: '/gh https://github.com 302\n',
      headersContent: '/*\n  ! Cache-Control\n  Cache-Control: public, max-age=60\n',
      fetcher: mockFetch,
    })

    expect(result.workerName).toBe('redirector-btw-cx')
    expect(result.totalFiles).toBe(2)
    expect(result.uploadedFiles).toBe(2)
    expect(calls[0]!.auth).toBe('Bearer cf-api-secret')
    expect(calls[1]!.auth).toBe('Bearer upload-jwt-1')
    expect(calls[2]!.auth).toBe('Bearer cf-api-secret')

    expect(capturedMetadata).toBeTruthy()
    expect(capturedMetadata!.main_module).toBeUndefined()
    const assetsMeta = capturedMetadata!.assets as { jwt: string, config: Record<string, string> }
    expect(assetsMeta.jwt).toBe('completion-jwt-2')
    expect(assetsMeta.config.not_found_handling).toBe('404-page')
    expect(assetsMeta.config._redirects).toContain('/gh https://github.com 302')
  })

  it('skips bucket upload when all files are already cached and binds custom domain by apex zone lookup', async () => {
    const mockFetch: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input.toString()
      if (url.endsWith('/assets-upload-session')) {
        return new Response(JSON.stringify({
          success: true,
          result: { jwt: 'direct-completion-jwt', buckets: [] },
        }), { status: 200 })
      }
      if (url.includes('/workers/scripts/')) {
        return new Response(JSON.stringify({ success: true, result: {} }), { status: 200 })
      }
      if (url.includes('/zones?name=go.btw.cx')) {
        return new Response(JSON.stringify({ success: true, result: [] }), { status: 200 })
      }
      if (url.includes('/zones?name=btw.cx')) {
        return new Response(JSON.stringify({
          success: true,
          result: [{ id: 'zone-999', name: 'btw.cx' }],
        }), { status: 200 })
      }
      if (url.endsWith('/workers/domains')) {
        return new Response(JSON.stringify({ success: true, result: { hostname: 'go.btw.cx' } }), { status: 200 })
      }
      throw new Error(`Unexpected URL: ${url}`)
    }

    const deployRes = await deployAssetsOnlyWorker({
      apiToken: 'tok',
      accountId: 'acc',
      workerName: 'redirector-go-btw-cx',
      files: [{ path: '/404.html', content: '404', contentType: 'text/html' }],
      redirectsContent: '',
      headersContent: '',
      fetcher: mockFetch,
    })
    expect(deployRes.uploadedFiles).toBe(0)
    expect(deployRes.reusedFiles).toBe(1)

    const bindRes = await attachWorkerCustomDomain({
      apiToken: 'tok',
      accountId: 'acc',
      workerName: 'redirector-go-btw-cx',
      hostname: 'go.btw.cx',
      fetcher: mockFetch,
    })
    expect(bindRes.status).toBe('bound')
    expect(bindRes.zoneName).toBe('btw.cx')
  })

  it('automatically resolves owning Cloudflare account across multiple accounts by Zone lookup', async () => {
    const mockFetch: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input.toString()
      if (url.includes('/zones?name=go.other.org')) {
        return new Response(JSON.stringify({ success: true, result: [] }), { status: 200 })
      }
      if (url.includes('/zones?name=other.org')) {
        return new Response(JSON.stringify({
          success: true,
          result: [{
            id: 'zone-acc-3',
            name: 'other.org',
            account: { id: '3333333333333333', name: 'Account #3' },
          }],
        }), { status: 200 })
      }
      throw new Error(`Unexpected URL: ${url}`)
    }

    // Even when globalAccountId is set to Account #1, Zone ownership wins for multi-account domains
    const resolved = await resolveCfAccountId({
      apiToken: 'tok',
      globalAccountId: '1111111111111111',
      hostname: 'go.other.org',
      fetcher: mockFetch,
    })
    expect(resolved.source).toBe('zone')
    expect(resolved.accountId).toBe('3333333333333333')
    expect(resolved.zone?.id).toBe('zone-acc-3')

    // Explicit per-domain override always takes highest precedence
    const overridden = await resolveCfAccountId({
      apiToken: 'tok',
      domainAccountId: '2222222222222222',
      globalAccountId: '1111111111111111',
      hostname: 'go.other.org',
      fetcher: mockFetch,
    })
    expect(overridden.source).toBe('domain')
    expect(overridden.accountId).toBe('2222222222222222')
  })
})

describe('Remote Streamable HTTP MCP Server + Token Security', () => {
  it('generates and verifies SHA-256 MCP tokens and preserves secrets across saveSystemSettings', async () => {
    const store = new D1ConfigStore(new NodeSqliteD1Adapter())
    const generated = await generateMcpApiToken()
    expect(generated.token.startsWith('rdr_')).toBe(true)
    expect(extractBearerToken(`Bearer ${generated.token}`)).toBe(generated.token)

    await store.saveSystemSettings({
      cfDeployApiToken: 'super-secret-cf-token-1234',
      defaultRedirectStatus: 302,
      defaultCacheMaxAgeSeconds: 60,
      mcpEnabled: true,
    }, 'admin@btw.cx')
    await store.setMcpToken(generated.hash, generated.preview, 'admin@btw.cx')

    // Subsequent settings save omitting cfDeployApiToken must preserve BOTH secrets
    const afterSave = await store.saveSystemSettings({
      defaultRedirectStatus: 307,
      defaultCacheMaxAgeSeconds: 120,
      mcpEnabled: true,
    }, 'admin@btw.cx')
    expect(afterSave.cfDeployApiToken).toBe('super-secret-cf-token-1234')
    expect(afterSave.mcpTokenHash).toBe(generated.hash)

    const pub = toPublicSystemSettings(afterSave)
    expect(pub.hasCfDeployApiToken).toBe(true)
    expect(pub.cfDeployApiTokenPreview).toBe('supe...1234')
    expect(pub.hasMcpToken).toBe(true)
    expect(pub.mcpTokenPreview).toBe(generated.preview)
    expect((pub as Record<string, unknown>).cfDeployApiToken).toBeUndefined()
    expect((pub as Record<string, unknown>).mcpTokenHash).toBeUndefined()

    const validCheck = await verifyMcpBearerToken({
      providedToken: generated.token,
      storedHash: afterSave.mcpTokenHash,
    })
    expect(validCheck.ok).toBe(true)

    const badCheck = await verifyMcpBearerToken({
      providedToken: 'rdr_wrong_token',
      storedHash: afterSave.mcpTokenHash,
    })
    expect(badCheck.ok).toBe(false)
  })

  it('executes full MCP JSON-RPC 2.0 workflow: initialize, tools/list, upsert_domain, upsert_route, upsert_card, publish_domain', async () => {
    const store = new D1ConfigStore(new NodeSqliteD1Adapter())
    await store.saveSystemSettings({
      cfDeployApiToken: 'cf-direct-tok',
      cfAccountId: 'a1b2c3d4e5f60708',
      mcpEnabled: true,
    }, 'admin@btw.cx')

    const mockFetch: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input.toString()
      if (url.endsWith('/assets-upload-session')) {
        return new Response(JSON.stringify({ success: true, result: { jwt: 'jwt-ok', buckets: [] } }), { status: 200 })
      }
      if (url.includes('/workers/scripts/')) {
        return new Response(JSON.stringify({ success: true, result: {} }), { status: 200 })
      }
      if (url.includes('/zones?name=btw.cx')) {
        return new Response(JSON.stringify({ success: true, result: [{ id: 'z1', name: 'btw.cx' }] }), { status: 200 })
      }
      if (url.endsWith('/workers/domains')) {
        return new Response(JSON.stringify({ success: true, result: {} }), { status: 200 })
      }
      throw new Error(`Unexpected fetch: ${url}`)
    }

    const ctx = { store, env: {}, actor: 'mcp:token', fetcher: mockFetch }

    // 1. initialize
    const initRes = await handleMcpJsonRpcRequest({ jsonrpc: '2.0', id: 1, method: 'initialize' }, ctx)
    expect((initRes?.result as { protocolVersion: string }).protocolVersion).toBe(MCP_PROTOCOL_VERSION)

    // 2. notification returns null (202 Accepted)
    const notifRes = await handleMcpJsonRpcRequest({ jsonrpc: '2.0', method: 'notifications/initialized' }, ctx)
    expect(notifRes).toBeNull()

    // 3. tools/list
    const listRes = await handleMcpJsonRpcRequest({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, ctx)
    expect(((listRes?.result as { tools: unknown[] }).tools).length).toBe(REDIRECTOR_MCP_TOOLS.length)

    // 4. upsert_domain with homeMode='404' and customPages
    const domRes = await handleMcpJsonRpcRequest({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: {
        name: 'upsert_domain',
        arguments: {
          domain: 'btw.cx',
          displayName: 'BTW Shortlinks',
          homeMode: '404',
          customPages: {
            notFoundTitle: '页面走丢了',
            notFoundDescription: '请检查 btw.cx 短链拼写',
          },
        },
      },
    }, ctx)
    const domText = ((domRes?.result as { content: Array<{ text: string }> }).content[0]!).text
    expect(domText).toContain('页面走丢了')

    // 5. upsert_route with randomSlug
    const routeRes = await handleMcpJsonRpcRequest({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: {
        name: 'upsert_route',
        arguments: {
          domain: 'btw.cx',
          randomSlug: true,
          target: 'https://github.com/shedya/Redirector',
          status: 302,
        },
      },
    }, ctx)
    const routeData = JSON.parse(((routeRes?.result as { content: Array<{ text: string }> }).content[0]!).text)
    expect(routeData.ok).toBe(true)
    expect(routeData.route.source).toMatch(/^\/[a-z0-9]{6}$/)

    // 6. upsert_card with json-render Bento preset
    const cardRes = await handleMcpJsonRpcRequest({
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: {
        name: 'upsert_card',
        arguments: {
          domain: 'btw.cx',
          card: {
            slug: 'me',
            title: 'My Bento',
            renderMode: 'json-render',
            jsonSpec: CARD_JSON_PRESETS[0]!.build({ title: 'My Bento', domain: 'btw.cx' }),
          },
        },
      },
    }, ctx)
    const cardData = JSON.parse(((cardRes?.result as { content: Array<{ text: string }> }).content[0]!).text)
    expect(cardData.ok).toBe(true)
    expect(cardData.card.slug).toBe('me')

    // 7. publish_domain via Direct Upload
    const pubRes = await handleMcpJsonRpcRequest({
      jsonrpc: '2.0',
      id: 6,
      method: 'tools/call',
      params: {
        name: 'publish_domain',
        arguments: { domain: 'btw.cx' },
      },
    }, ctx)
    const pubData = JSON.parse(((pubRes?.result as { content: Array<{ text: string }> }).content[0]!).text)
    expect(pubData.ok).toBe(true)
    expect(pubData.mode).toBe('direct')
    expect(pubData.workerName).toBe('redirector-btw-cx')
    expect(pubData.domainBinding.status).toBe('bound')
  })
})
