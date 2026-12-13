import { DatabaseSync } from 'node:sqlite'
import { describe, expect, it } from 'vitest'
import type { D1DatabaseLike, D1PreparedStatementLike } from '../server/utils/cf-env'
import { D1ConfigStore } from '../server/utils/d1-store'
import {
  createDefaultCardI18n,
  createDefaultCardTheme,
  type CardConfig,
} from '../shared/schemas/card'
import { cardSlugSchema } from '../shared/schemas/common'
import {
  createDefaultDomainCustomPages,
  type DomainConfigRecord,
} from '../shared/schemas/domain'
import { createDefaultDomainAnalytics } from '../shared/utils/analytics'
import {
  detectKnownPublicPhraseKey,
  extractSpecI18n,
  resolveLocalizedJsonSpec,
  resolvePublicLocale,
  translateKnownPublicPhrase,
} from '../shared/utils/i18n'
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

function makeDomain(domain = 'vaulta.btw.cx'): DomainConfigRecord {
  const now = '2026-12-13T00:00:00.000Z'
  return {
    domain,
    displayName: 'VAULTA',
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
  }
}

function makeCard(overrides: Partial<CardConfig> = {}): CardConfig {
  const now = '2026-12-13T00:00:00.000Z'
  return {
    version: 1,
    slug: 'GILDEDDEITY',
    enabled: true,
    renderMode: 'standard',
    title: 'VAULTA\nGILDED DEITY',
    subtitle: 'Choose music service',
    bio: '',
    avatarUrl: 'https://cdn.example.com/cover.jpg',
    badge: 'Single',
    theme: createDefaultCardTheme('minimal'),
    socials: [],
    links: [
      {
        id: 'spotify',
        title: 'Spotify',
        url: 'https://open.spotify.com/track/67qI4o7THv4PmkSQtc8hYS',
        icon: 'i-simple-icons-spotify',
        brandLogo: 'spotify',
        actionText: 'Play',
        highlight: true,
        enabled: true,
      },
    ],
    i18n: createDefaultCardI18n(),
    seo: { noindex: false },
    analytics: { enableWebAnalytics: true },
    footerText: 'Official Release',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }
}

describe('public i18n resolver & phrase translations', () => {
  it('resolves browser language tags to the 5 supported locales with fallback', () => {
    expect(resolvePublicLocale('zh-CN')).toBe('zh-CN')
    expect(resolvePublicLocale('zh-SG')).toBe('zh-CN')
    expect(resolvePublicLocale('zh-TW')).toBe('zh-TW')
    expect(resolvePublicLocale('zh-HK')).toBe('zh-TW')
    expect(resolvePublicLocale('zh-Hant-MO')).toBe('zh-TW')
    expect(resolvePublicLocale('en-US')).toBe('en')
    expect(resolvePublicLocale('ja-JP')).toBe('ja')
    expect(resolvePublicLocale('ko-KR')).toBe('ko')
    expect(resolvePublicLocale(['fr-FR', 'ja-JP', 'en-US'], 'zh-CN')).toBe('ja')
    expect(resolvePublicLocale('de-DE', 'en')).toBe('en')
  })

  it('auto-translates built-in Smart Link phrases across all 5 locales', () => {
    expect(detectKnownPublicPhraseKey('Choose music service')).toBe('chooseService')
    expect(detectKnownPublicPhraseKey('选择收听平台')).toBe('chooseService')
    expect(detectKnownPublicPhraseKey('播放')).toBe('play')
    expect(detectKnownPublicPhraseKey('Play')).toBe('play')

    expect(translateKnownPublicPhrase('Choose music service', 'zh-CN')).toBe('选择收听平台')
    expect(translateKnownPublicPhrase('Choose music service', 'zh-TW')).toBe('選擇收聽平台')
    expect(translateKnownPublicPhrase('选择收听平台', 'en')).toBe('Choose music service')
    expect(translateKnownPublicPhrase('Choose music service', 'ja')).toBe('音楽サービスを選択')
    expect(translateKnownPublicPhrase('Choose music service', 'ko')).toBe('음악 서비스 선택')

    expect(translateKnownPublicPhrase('Play', 'zh-CN')).toBe('播放')
    expect(translateKnownPublicPhrase('Play', 'ja')).toBe('再生')
    expect(translateKnownPublicPhrase('Play', 'ko')).toBe('재생')

    // Release badge & action phrases across all 5 locales
    expect(detectKnownPublicPhraseKey('Single')).toBe('single')
    expect(translateKnownPublicPhrase('Single', 'zh-CN')).toBe('单曲')
    expect(translateKnownPublicPhrase('Single', 'zh-TW')).toBe('單曲')
    expect(translateKnownPublicPhrase('Single', 'en')).toBe('Single')
    expect(translateKnownPublicPhrase('Single', 'ja')).toBe('シングル')
    expect(translateKnownPublicPhrase('Single', 'ko')).toBe('싱글')

    expect(translateKnownPublicPhrase('Album', 'zh-CN')).toBe('专辑')
    expect(translateKnownPublicPhrase('Album', 'ja')).toBe('アルバム')
    expect(translateKnownPublicPhrase('Pre-save', 'zh-TW')).toBe('預存')
    expect(translateKnownPublicPhrase('Pre-save', 'ko')).toBe('사전 저장')
    expect(translateKnownPublicPhrase('Official Release', 'ja')).toBe('公式リリース')
    expect(translateKnownPublicPhrase('Music Video', 'ko')).toBe('뮤직비디오')

    // Non-built-in text stays unchanged
    expect(translateKnownPublicPhrase('Custom CTA', 'ja')).toBe('Custom CTA')
  })

  it('extracts state.i18n safely without allowing URL overrides and respects precedence', () => {
    const spec = {
      root: 'root',
      state: {
        i18n: {
          ja: {
            hero: {
              title: 'VAULTA\nギルデッド・デイティ',
              subtitle: '配信ストアを選択',
              badge: '先行シングル',
              coverUrl: 'https://evil.example.com/phish.jpg',
            },
            sp: {
              actionText: '聴いてみる',
              url: 'https://evil.example.com/redirect',
            },
          },
          en: {
            hero: {
              subtitle: 'Stream on your platform',
            },
          },
        },
      },
      elements: {
        root: { type: 'Stack', props: { gap: 'md' }, children: ['hero', 'sp'] },
        hero: {
          type: 'MediaHero',
          props: {
            title: 'VAULTA\nGILDED DEITY',
            subtitle: '选择收听平台',
            badge: 'Single',
            coverUrl: 'https://cdn.example.com/cover.jpg',
          },
        },
        sp: {
          type: 'ServiceRow',
          props: {
            title: 'Spotify',
            brandLogo: 'spotify',
            url: 'https://open.spotify.com/track/67qI4o7THv4PmkSQtc8hYS',
            actionText: '播放',
          },
        },
      },
    }

    const extracted = extractSpecI18n(spec)
    expect(extracted.ja?.hero?.title).toBe('VAULTA\nギルデッド・デイティ')
    expect(extracted.ja?.hero?.coverUrl).toBeUndefined()
    expect(extracted.ja?.sp?.url).toBeUndefined()

    // Precedence: cardOverride > spec.state.i18n > built-in phrase > original
    const jaResolved = resolveLocalizedJsonSpec(spec, 'ja', {
      subtitle: 'Admin Overridden JA Subtitle',
    })
    expect(jaResolved.elements.hero?.props?.title).toBe('VAULTA\nギルデッド・デイティ')
    expect(jaResolved.elements.hero?.props?.subtitle).toBe('Admin Overridden JA Subtitle')
    expect(jaResolved.elements.hero?.props?.badge).toBe('先行シングル')
    expect(jaResolved.elements.hero?.props?.coverUrl).toBe('https://cdn.example.com/cover.jpg')
    expect(jaResolved.elements.sp?.props?.actionText).toBe('聴いてみる')
    expect(jaResolved.elements.sp?.props?.url).toBe('https://open.spotify.com/track/67qI4o7THv4PmkSQtc8hYS')

    // Falls back cleanly to built-in phrase translation when neither cardOverride nor state.i18n overrides a known phrase
    const koResolved = resolveLocalizedJsonSpec(spec, 'ko')
    expect(koResolved.elements.hero?.props?.subtitle).toBe('음악 서비스 선택')
    expect(koResolved.elements.hero?.props?.badge).toBe('싱글')
    expect(koResolved.elements.sp?.props?.actionText).toBe('재생')
  })
})

describe('uppercase card slug preservation & D1 case-insensitive uniqueness', () => {
  it('preserves uppercase card slugs while rejecting reserved slugs case-insensitively', () => {
    expect(cardSlugSchema.parse('GILDEDDEITY')).toBe('GILDEDDEITY')
    expect(cardSlugSchema.parse('My-Release-2026')).toBe('My-Release-2026')
    expect(() => cardSlugSchema.parse('ADMIN')).toThrow()
    expect(() => cardSlugSchema.parse('Api')).toThrow()
  })

  it('allows case-only rename in D1 while preventing case-insensitive duplicates across cards', async () => {
    const store = new D1ConfigStore(new NodeSqliteD1Adapter())
    await store.upsertDomain({
      domain: 'vaulta.btw.cx',
      displayName: 'VAULTA',
      defaultRedirectStatus: 302,
      homeMode: 'landing',
      cacheMaxAgeSeconds: 60,
    }, 'admin@vaulta.btw.cx')

    // 1. Save lowercase slug initially
    const initial = await store.saveCard('vaulta.btw.cx', {
      slug: 'gildeddeity',
      enabled: true,
      renderMode: 'standard',
      title: 'VAULTA\nGILDED DEITY',
      theme: createDefaultCardTheme('minimal'),
      socials: [],
      links: [],
      seo: { noindex: false },
      analytics: { enableWebAnalytics: true },
    }, 'admin@vaulta.btw.cx')
    expect(initial.slug).toBe('gildeddeity')

    // 2. Rename to uppercase GILDEDDEITY (case-only rename should succeed!)
    const renamed = await store.saveCard('vaulta.btw.cx', {
      slug: 'GILDEDDEITY',
      enabled: true,
      renderMode: 'standard',
      title: 'VAULTA\nGILDED DEITY',
      theme: createDefaultCardTheme('minimal'),
      socials: [],
      links: [],
      seo: { noindex: false },
      analytics: { enableWebAnalytics: true },
    }, 'admin@vaulta.btw.cx', 'gildeddeity')
    expect(renamed.slug).toBe('GILDEDDEITY')

    const cards = await store.listCards('vaulta.btw.cx')
    expect(cards.map(c => c.slug)).toEqual(['GILDEDDEITY'])

    // 3. Creating a separate card with conflicting casing must be rejected
    await expect(store.saveCard('vaulta.btw.cx', {
      slug: 'GildedDeity',
      enabled: true,
      renderMode: 'standard',
      title: 'Duplicate',
      theme: createDefaultCardTheme('minimal'),
      socials: [],
      links: [],
      seo: { noindex: false },
      analytics: { enableWebAnalytics: true },
    }, 'admin@vaulta.btw.cx')).rejects.toThrow(/冲突/)
  })

  it('emits exact uppercase slug paths in Direct Upload static bundle', () => {
    const bundle = buildDirectUploadSiteBundle({
      domainConfig: makeDomain('vaulta.btw.cx'),
      routes: [],
      cards: [makeCard({ slug: 'GILDEDDEITY' })],
    })
    const paths = bundle.files.map(f => f.path)
    expect(paths).toContain('/GILDEDDEITY/index.html')
    expect(paths).not.toContain('/gildeddeity/index.html')
  })
})

describe('static card HTML i18n switcher & stacked badge alignment', () => {
  it('renders zero-quota language switcher, i18n hooks, and stacks badge above h1 in smartlink layout', () => {
    const card = makeCard({
      theme: {
        ...createDefaultCardTheme('minimal'),
        layout: 'smartlink',
      },
      i18n: {
        autoDetect: true,
        defaultLocale: 'en',
        showLanguageSwitcher: true,
        translations: {
          ja: {
            subtitle: '配信サービスを選択',
          },
        },
      },
    })

    const html = renderStaticCardHtml(card, { domain: 'vaulta.btw.cx' })
    expect(html).toContain('<html lang="en">')
    expect(html).toContain('id="r-lang-select"')
    expect(html).toContain('class="r-lang-wrap"')
    expect(html).toContain('data-i18n-phrase="chooseService"')
    expect(html).toContain('data-i18n-phrase="single"')
    expect(html).toContain('data-i18n-phrase="play"')
    expect(html).toContain('data-i18n-field="title"')
    expect(html).toContain('I18N_UI=')
    expect(html).toContain('配信サービスを選択')

    // Badge MUST be rendered BEFORE <h1> so multi-line titles stay perfectly centered
    const badgeIdx = html.indexOf('<span class="badge sl-badge"')
    const h1Idx = html.indexOf('<h1 class="redirector-title"')
    expect(badgeIdx).toBeGreaterThan(-1)
    expect(h1Idx).toBeGreaterThan(badgeIdx)
  })

  it('stacks badge above h1 in json-render MediaHero, emits I18N_SPEC and data-i18n-el, and hides switcher when disabled', () => {
    const card = makeCard({
      renderMode: 'json-render',
      i18n: {
        autoDetect: true,
        defaultLocale: 'zh-CN',
        showLanguageSwitcher: false,
        translations: {},
      },
      jsonSpec: {
        root: 'root',
        state: {
          i18n: {
            ja: {
              hero: {
                subtitle: '音楽配信ストア',
              },
            },
          },
        },
        elements: {
          root: {
            type: 'Stack',
            props: { gap: 'md', align: 'stretch' },
            children: ['hero', 'services'],
          },
          hero: {
            type: 'MediaHero',
            props: {
              title: 'VAULTA\nGILDED DEITY',
              subtitle: 'Choose music service',
              badge: 'Single',
              coverUrl: 'https://cdn.example.com/cover.jpg',
            },
          },
          services: {
            type: 'ServiceList',
            props: { variant: 'card' },
            children: ['sp'],
          },
          sp: {
            type: 'ServiceRow',
            props: {
              title: 'Spotify',
              brandLogo: 'spotify',
              url: 'https://open.spotify.com/track/67qI4o7THv4PmkSQtc8hYS',
              actionText: 'Play',
              highlight: true,
            },
          },
        },
      },
    })

    const html = renderStaticCardHtml(card, { domain: 'vaulta.btw.cx' })
    expect(html).not.toContain('id="r-lang-select"')
    expect(html).toContain('I18N_SPEC=')
    expect(html).toContain('音楽配信ストア')
    expect(html).toContain('data-i18n-el="hero:badge"')
    expect(html).toContain('data-i18n-phrase="single"')
    expect(html).toContain('data-i18n-phrase="chooseService"')
    expect(html).toContain('data-i18n-phrase="play"')

    const badgeIdx = html.indexOf('<span class="badge sl-badge"')
    const h1Idx = html.indexOf('<h1 class="redirector-title"')
    expect(badgeIdx).toBeGreaterThan(-1)
    expect(h1Idx).toBeGreaterThan(badgeIdx)
  })
})
