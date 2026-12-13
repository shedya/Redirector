import { DatabaseSync } from 'node:sqlite'
import { describe, expect, it } from 'vitest'
import type { D1DatabaseLike, D1PreparedStatementLike } from '../server/utils/cf-env'
import { D1ConfigStore } from '../server/utils/d1-store'
import { toPublicDomainConfig } from '../shared/schemas/domain'

type SqliteParam = string | number | bigint | Uint8Array | null

/**
 * Real SQLite-backed D1 adapter using Node 22 built-in `node:sqlite`,
 * verifying actual SQL syntax, UNIQUE constraints, ON CONFLICT upserts, and transactions.
 */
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

describe('D1ConfigStore (real SQLite)', () => {
  it('isolates multiple domains and masks private deployHookUrl on public export', async () => {
    const store = new D1ConfigStore(new NodeSqliteD1Adapter())

    const saved = await store.upsertDomain({
      domain: 'go.alpha.com',
      displayName: 'Alpha Shortlinks',
      workerName: 'redirector-alpha',
      deployHookUrl: 'https://api.cloudflare.com/client/v4/workers/builds/deploy_hooks/secret-token-9999',
      webAnalyticsToken: 'cf-token-abc',
      defaultRedirectStatus: 302,
      homeMode: 'landing',
      cacheMaxAgeSeconds: 60,
    }, 'admin@alpha.com')

    expect(saved.deployHookUrl).toContain('secret-token-9999')
    expect(saved.webAnalyticsToken).toBe('cf-token-abc')
    expect(saved.analytics.cloudflare.token).toBe('cf-token-abc')

    const pub = toPublicDomainConfig(saved)
    expect(pub.hasDeployHook).toBe(true)
    expect(pub.deployHookPreview).not.toContain('secret-token')
    expect('deployHookUrl' in pub).toBe(false)
    expect(pub.analytics.cloudflare.token).toBe('cf-token-abc')

    // Updating without deployHookUrl preserves the existing private hook
    const updated = await store.upsertDomain({
      domain: 'go.alpha.com',
      displayName: 'Alpha Renamed',
      workerName: 'redirector-alpha',
      webAnalyticsToken: 'cf-token-abc',
      defaultRedirectStatus: 307,
      homeMode: 'landing',
      cacheMaxAgeSeconds: 120,
    }, 'admin@alpha.com')

    expect(updated.deployHookUrl).toContain('secret-token-9999')
    expect(updated.defaultRedirectStatus).toBe(307)
    expect(updated.cacheMaxAgeSeconds).toBe(120)
  })

  it('persists multi-provider analytics_json and keeps webAnalyticsToken synced across updates', async () => {
    const store = new D1ConfigStore(new NodeSqliteD1Adapter())

    const created = await store.upsertDomain({
      domain: 'go.metrics.com',
      displayName: 'Metrics Shortlinks',
      analytics: {
        cloudflare: { token: 'cf-tok-999' },
        posthog: { apiKey: 'phc_test_key', apiHost: 'https://eu.i.posthog.com/' },
        umami: { websiteId: 'umami-id-1', scriptUrl: 'https://umami.metrics.com/script.js' },
        plausible: { domain: 'go.metrics.com', scriptUrl: 'https://plausible.metrics.com/js/script.js' },
        ga4: { measurementId: 'G-METRICS123' },
        customBeacon: { endpointUrl: 'https://ingest.metrics.com/beacon' },
      },
      defaultRedirectStatus: 308,
      homeMode: 'landing',
      cacheMaxAgeSeconds: 60,
    }, 'admin@metrics.com')

    expect(created.webAnalyticsToken).toBe('cf-tok-999')
    expect(created.analytics).toEqual({
      cloudflare: { token: 'cf-tok-999' },
      posthog: { apiKey: 'phc_test_key', apiHost: 'https://eu.i.posthog.com' },
      umami: { websiteId: 'umami-id-1', scriptUrl: 'https://umami.metrics.com/script.js' },
      plausible: { domain: 'go.metrics.com', scriptUrl: 'https://plausible.metrics.com/js/script.js' },
      ga4: { measurementId: 'G-METRICS123' },
      customBeacon: { endpointUrl: 'https://ingest.metrics.com/beacon' },
    })

    // Reload from SQLite and verify round-trip + toPublicDomainConfig
    const reloaded = await store.getDomain('go.metrics.com')
    expect(reloaded?.analytics).toEqual(created.analytics)
    expect(reloaded?.webAnalyticsToken).toBe('cf-tok-999')
    expect(toPublicDomainConfig(reloaded!).analytics).toEqual(created.analytics)

    // Legacy update omitting `analytics` preserves non-Cloudflare providers while updating CF token
    const legacyUpdated = await store.upsertDomain({
      domain: 'go.metrics.com',
      displayName: 'Metrics Shortlinks v2',
      webAnalyticsToken: 'cf-tok-new',
      defaultRedirectStatus: 302,
      homeMode: 'landing',
      cacheMaxAgeSeconds: 90,
    }, 'admin@metrics.com')

    expect(legacyUpdated.webAnalyticsToken).toBe('cf-tok-new')
    expect(legacyUpdated.analytics.cloudflare.token).toBe('cf-tok-new')
    expect(legacyUpdated.analytics.posthog).toEqual({ apiKey: 'phc_test_key', apiHost: 'https://eu.i.posthog.com' })
    expect(legacyUpdated.analytics.umami.websiteId).toBe('umami-id-1')
    expect(legacyUpdated.analytics.plausible.domain).toBe('go.metrics.com')
    expect(legacyUpdated.analytics.ga4.measurementId).toBe('G-METRICS123')
    expect(legacyUpdated.analytics.customBeacon.endpointUrl).toBe('https://ingest.metrics.com/beacon')

    // Clearing Cloudflare token while keeping PostHog syncs both fields to empty
    const clearedCf = await store.upsertDomain({
      domain: 'go.metrics.com',
      displayName: 'Metrics PostHog Only',
      webAnalyticsToken: '',
      analytics: {
        ...legacyUpdated.analytics,
        cloudflare: { token: '' },
      },
      defaultRedirectStatus: 302,
      homeMode: 'landing',
      cacheMaxAgeSeconds: 90,
    }, 'admin@metrics.com')

    expect(clearedCf.webAnalyticsToken).toBe('')
    expect(clearedCf.analytics.cloudflare.token).toBe('')
    expect(clearedCf.analytics.posthog.apiKey).toBe('phc_test_key')
  })

  it('auto-migrates legacy databases missing analytics_json and track_clicks cleanly in ensureSchema()', async () => {
    const adapter = new NodeSqliteD1Adapter()
    const now = '2026-01-01T00:00:00.000Z'

    // Simulate v1 schema BEFORE migrations 0002 (track_clicks) and 0003 (analytics_json)
    adapter.sqlite.exec(`
      CREATE TABLE domains (
        domain TEXT PRIMARY KEY,
        display_name TEXT NOT NULL,
        worker_name TEXT NOT NULL DEFAULT '',
        deploy_hook_url TEXT NOT NULL DEFAULT '',
        web_analytics_token TEXT NOT NULL DEFAULT '',
        default_redirect_status INTEGER NOT NULL DEFAULT 302,
        home_mode TEXT NOT NULL DEFAULT 'landing',
        home_redirect_url TEXT,
        home_card_slug TEXT,
        cache_max_age_seconds INTEGER NOT NULL DEFAULT 60,
        revision INTEGER NOT NULL DEFAULT 0,
        last_modified_at TEXT,
        last_modified_by TEXT,
        last_published_revision INTEGER NOT NULL DEFAULT 0,
        last_published_at TEXT,
        last_published_by TEXT,
        last_publish_status TEXT NOT NULL DEFAULT 'idle',
        last_publish_message TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE routes (
        id TEXT PRIMARY KEY,
        domain TEXT NOT NULL,
        source TEXT NOT NULL,
        source_lower TEXT NOT NULL,
        target TEXT NOT NULL,
        status INTEGER NOT NULL DEFAULT 302,
        enabled INTEGER NOT NULL DEFAULT 1,
        note TEXT NOT NULL DEFAULT '',
        tags_json TEXT NOT NULL DEFAULT '[]',
        expires_at TEXT,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(domain, source_lower)
      );
      CREATE TABLE cards (
        domain TEXT NOT NULL,
        slug TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 1,
        config_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (domain, slug)
      );
      INSERT INTO domains (domain, display_name, web_analytics_token, created_at, updated_at)
      VALUES ('legacy.example.com', 'Legacy Site', 'legacy-cf-token', '${now}', '${now}');
      INSERT INTO routes (id, domain, source, source_lower, target, status, enabled, created_at, updated_at)
      VALUES ('r-old', 'legacy.example.com', '/old', '/old', 'https://example.com/old', 301, 1, '${now}', '${now}');
    `)

    const store = new D1ConfigStore(adapter)

    // Reading legacy records triggers ensureSchema() auto-migration
    const domain = await store.getDomain('legacy.example.com')
    expect(domain?.webAnalyticsToken).toBe('legacy-cf-token')
    expect(domain?.analytics.cloudflare.token).toBe('legacy-cf-token')
    expect(domain?.analytics.posthog.apiKey).toBe('')

    const existingRoutes = await store.getRoutes('legacy.example.com')
    expect(existingRoutes.data.routes).toHaveLength(1)
    expect(existingRoutes.data.routes[0]?.trackClicks).toBe(false)

    // New columns accept writes immediately after auto-migration
    const upgradedDomain = await store.upsertDomain({
      domain: 'legacy.example.com',
      displayName: 'Upgraded Legacy Site',
      analytics: {
        cloudflare: { token: 'legacy-cf-token' },
        posthog: { apiKey: 'phc_migrated', apiHost: 'https://us.i.posthog.com' },
        umami: { websiteId: '', scriptUrl: 'https://cloud.umami.is/script.js' },
        plausible: { domain: '', scriptUrl: 'https://plausible.io/js/script.js' },
        ga4: { measurementId: '' },
        customBeacon: { endpointUrl: '' },
      },
      defaultRedirectStatus: 302,
      homeMode: 'landing',
      cacheMaxAgeSeconds: 60,
    }, 'admin@legacy.example.com')
    expect(upgradedDomain.analytics.posthog.apiKey).toBe('phc_migrated')

    const savedRoutes = await store.saveRoutes(
      'legacy.example.com',
      [
        { source: '/gh', target: 'https://github.com/shedya/Redirector', status: 307, enabled: true, trackClicks: true, note: '', tags: [], expiresAt: null },
        { source: '/perm', target: 'https://example.com/perm', status: 308, enabled: true, trackClicks: false, note: '', tags: [], expiresAt: null },
      ],
      'admin@legacy.example.com',
    )
    expect(savedRoutes.data.routes.map(r => [r.source, r.status, r.trackClicks])).toEqual([
      ['/gh', 307, true],
      ['/perm', 308, false],
    ])
    expect(savedRoutes.warnings.some(w => w.includes('308'))).toBe(true)
  })

  it('enforces optimistic revision locking on route saves and preserves order & custom status codes', async () => {
    const store = new D1ConfigStore(new NodeSqliteD1Adapter())

    const first = await store.saveRoutes(
      'go.example.com',
      [{ source: '/a', target: 'https://example.com/a', status: 301, enabled: true, trackClicks: true, note: '', tags: ['t1'], expiresAt: null }],
      'user1@example.com',
    )

    expect(first.data.routes[0]?.trackClicks).toBe(true)
    expect(first.data.routes[0]?.status).toBe(301)
    expect(first.warnings.some(w => w.includes('301'))).toBe(true)

    const second = await store.saveRoutes(
      'go.example.com',
      [
        { source: '/b', target: 'https://example.com/b', status: 307, enabled: true, trackClicks: false, note: '', tags: [], expiresAt: null },
        { source: '/a', target: 'https://example.com/a', status: 308, enabled: true, trackClicks: true, note: '', tags: ['t1'], expiresAt: null },
      ],
      'user2@example.com',
      first.etag,
    )

    expect(second.data.routes.map(r => r.source)).toEqual(['/b', '/a'])
    expect(second.warnings.some(w => w.includes('308'))).toBe(true)
    const reloaded = await store.getRoutes('go.example.com')
    expect(reloaded.data.routes.map(r => [r.source, r.status, r.trackClicks])).toEqual([
      ['/b', 307, false],
      ['/a', 308, true],
    ])

    // Stale revision tag fails with 409 Conflict
    await expect(store.saveRoutes(
      'go.example.com',
      [{ source: '/c', target: 'https://example.com/c', status: 302, enabled: true, note: '', tags: [], expiresAt: null }],
      'user1@example.com',
      first.etag,
    )).rejects.toMatchObject({ statusCode: 409 })
  })

  it('blocks slug collisions between redirect rules and aggregator cards and supports card rename', async () => {
    const store = new D1ConfigStore(new NodeSqliteD1Adapter())

    await store.saveCard('go.example.com', {
      slug: 'bio',
      enabled: true,
      title: 'Bio Page',
      subtitle: '',
      bio: '',
      badge: '',
      theme: { preset: 'minimal', buttonStyle: 'rounded', layout: 'centered' },
      socials: [],
      links: [],
      seo: { metaTitle: '', metaDescription: '', noindex: false },
      analytics: { enableWebAnalytics: true },
      footerText: '',
    }, 'admin@example.com')

    await expect(store.saveRoutes(
      'go.example.com',
      [{ source: '/bio', target: 'https://evil.com', status: 302, enabled: true, note: '', tags: [], expiresAt: null }],
      'admin@example.com',
    )).rejects.toMatchObject({ statusCode: 422 })

    // Rename card `bio` -> `profile`
    await store.saveCard('go.example.com', {
      slug: 'profile',
      enabled: true,
      title: 'Profile Page',
      subtitle: '',
      bio: '',
      badge: '',
      theme: { preset: 'glass', buttonStyle: 'pill', layout: 'centered' },
      socials: [],
      links: [],
      seo: { metaTitle: '', metaDescription: '', noindex: false },
      analytics: { enableWebAnalytics: true },
      footerText: '',
    }, 'admin@example.com', 'bio')

    expect(await store.getCard('go.example.com', 'bio')).toBeNull()
    expect((await store.getCard('go.example.com', 'profile'))?.title).toBe('Profile Page')

    // Now `/bio` is free for a redirect rule
    await store.saveRoutes(
      'go.example.com',
      [{ source: '/bio', target: '/profile', status: 302, enabled: true, note: '', tags: [], expiresAt: null }],
      'admin@example.com',
    )

    const meta = await store.getMeta('go.example.com')
    expect(meta.routeCount).toBe(1)
    expect(meta.cardCount).toBe(1)
    expect(meta.revision).toBeGreaterThan(meta.lastPublishedRevision)
  })

  it('persists global system settings (Zero Trust Access + default analytics) and rejects half-configured Access', async () => {
    const store = new D1ConfigStore(new NodeSqliteD1Adapter())

    const initial = await store.getSystemSettings()
    expect(initial.cfAccessTeamDomain).toBe('')
    expect(initial.cfAccessAud).toBe('')
    expect(initial.defaultRedirectStatus).toBe(302)
    expect(initial.defaultCacheMaxAgeSeconds).toBe(60)
    expect(initial.d1DatabaseName).toBe('redirector-db')

    await expect(store.saveSystemSettings({
      cfAccessTeamDomain: 'my-team.cloudflareaccess.com',
      cfAccessAud: '',
    }, 'admin@example.com')).rejects.toThrow(/同时填写/)

    const saved = await store.saveSystemSettings({
      cfAccessTeamDomain: 'https://My-Team.CloudflareAccess.com/',
      cfAccessAud: 'aud-1,\naud-2',
      defaultRedirectStatus: 307,
      defaultCacheMaxAgeSeconds: 120,
      defaultAnalytics: {
        cloudflare: { token: 'global-cf-tok' },
        posthog: { apiKey: 'phc_global_123', apiHost: 'https://eu.i.posthog.com/' },
        umami: { websiteId: '', scriptUrl: 'https://cloud.umami.is/script.js' },
        plausible: { domain: '', scriptUrl: 'https://plausible.io/js/script.js' },
        ga4: { measurementId: 'G-GLOBAL123' },
        customBeacon: { endpointUrl: '' },
      },
      cfAccountId: '0123456789abcdef0123456789abcdef',
      cfD1DatabaseId: '11111111-2222-3333-4444-555555555555',
      d1DatabaseName: 'custom-redirector-db',
    }, 'admin@example.com')

    expect(saved.cfAccessTeamDomain).toBe('my-team.cloudflareaccess.com')
    expect(saved.cfAccessAud).toBe('aud-1, aud-2')
    expect(saved.defaultRedirectStatus).toBe(307)
    expect(saved.defaultCacheMaxAgeSeconds).toBe(120)
    expect(saved.defaultAnalytics.cloudflare.token).toBe('global-cf-tok')
    expect(saved.defaultAnalytics.posthog.apiHost).toBe('https://eu.i.posthog.com')
    expect(saved.defaultAnalytics.ga4.measurementId).toBe('G-GLOBAL123')
    expect(saved.updatedBy).toBe('admin@example.com')

    const reloaded = await store.getSystemSettings()
    expect(reloaded.cfAccessTeamDomain).toBe('my-team.cloudflareaccess.com')
    expect(reloaded.cfAccessAud).toBe('aud-1, aud-2')
    expect(reloaded.defaultAnalytics.posthog.apiKey).toBe('phc_global_123')
    expect(reloaded.d1DatabaseName).toBe('custom-redirector-db')
  })

  it('bumps domain revision when global defaultAnalytics change and keeps it unchanged for non-publish settings', async () => {
    const store = new D1ConfigStore(new NodeSqliteD1Adapter())

    await store.upsertDomain({
      domain: 'ph.example.com',
      displayName: 'PostHog Test',
    }, 'admin@example.com')

    const initialMeta = await store.getMeta('ph.example.com')
    await store.recordPublishResult('ph.example.com', {
      status: 'triggered',
      message: 'ok',
      publishedRevision: initialMeta.revision,
      actor: 'admin@example.com',
    })
    const publishedMeta = await store.getMeta('ph.example.com')
    expect(publishedMeta.revision).toBe(publishedMeta.lastPublishedRevision)

    // Saving non-publish setting (mcpEnabled) should NOT bump domain revision
    await store.saveSystemSettings({
      mcpEnabled: false,
    }, 'admin@example.com')
    const afterMcpMeta = await store.getMeta('ph.example.com')
    expect(afterMcpMeta.revision).toBe(publishedMeta.revision)

    // Updating global defaultAnalytics MUST bump domain revision so user knows to redeploy
    await store.saveSystemSettings({
      mcpEnabled: false,
      defaultAnalytics: {
        cloudflare: { token: '' },
        posthog: { apiKey: 'phc_global_dirty_1', apiHost: 'https://us.i.posthog.com' },
        umami: { websiteId: '', scriptUrl: 'https://cloud.umami.is/script.js' },
        plausible: { domain: '', scriptUrl: 'https://plausible.io/js/script.js' },
        ga4: { measurementId: '' },
        customBeacon: { endpointUrl: '' },
      },
    }, 'admin@example.com')

    const afterAnalyticsMeta = await store.getMeta('ph.example.com')
    expect(afterAnalyticsMeta.revision).toBeGreaterThan(publishedMeta.lastPublishedRevision)
  })
})
