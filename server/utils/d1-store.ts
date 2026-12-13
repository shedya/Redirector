import { createError } from 'h3'
import type * as z from 'zod'
import type { D1DatabaseLike } from './cf-env'
import {
  cardConfigSchema,
  cardInputSchema,
  type CardConfig,
  type CardInputRaw,
} from '../../shared/schemas/card'
import {
  cardSlugSchema,
  domainSchema,
  normalizeDomain,
  normalizeRouteSource,
} from '../../shared/schemas/common'
import {
  createDefaultDomainCustomPages,
  domainConfigInputSchema,
  domainConfigRecordSchema,
  domainCustomPagesSchema,
  domainMetaSchema,
  type DomainAnalytics,
  type DomainConfigRecord,
  type DomainCustomPages,
  type DomainMeta,
} from '../../shared/schemas/domain'
import {
  redirectRuleInputSchema,
  redirectRuleSchema,
  type DomainRoutesFile,
  type RedirectRule,
  type RedirectRuleInput,
} from '../../shared/schemas/route'
import {
  createDefaultSystemSettings,
  parseSystemSettingsJson,
  systemSettingsInputSchema,
  type SystemSettingsInput,
  type SystemSettingsRecord,
} from '../../shared/schemas/settings'
import { resolveDomainAnalytics } from '../../shared/utils/analytics'
import { generateRedirectsFile } from '../../shared/utils/cloudflare-artifacts'

interface DomainRow {
  domain: string
  display_name: string
  worker_name: string
  cf_account_id?: string | null
  deploy_hook_url: string
  web_analytics_token: string
  analytics_json?: string | null
  custom_pages_json?: string | null
  default_redirect_status: number
  home_mode: string
  home_redirect_url: string | null
  home_card_slug: string | null
  cache_max_age_seconds: number
  revision: number
  last_modified_at: string | null
  last_modified_by: string | null
  last_published_revision: number
  last_published_at: string | null
  last_published_by: string | null
  last_publish_status: string
  last_publish_message: string | null
  created_at: string
  updated_at: string
}

interface RouteRow {
  id: string
  domain: string
  source: string
  source_lower: string
  target: string
  status: number
  enabled: number
  track_clicks?: number
  note: string
  tags_json: string
  expires_at: string | null
  sort_order: number
  created_at: string
  updated_at: string
}

interface CardRow {
  domain: string
  slug: string
  enabled: number
  config_json: string
  created_at: string
  updated_at: string
}

interface SystemSettingsRow {
  id: number
  config_json: string
  updated_at: string
  updated_by: string | null
}

const INIT_SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS domains (
    domain TEXT PRIMARY KEY,
    display_name TEXT NOT NULL,
    worker_name TEXT NOT NULL DEFAULT '',
    cf_account_id TEXT NOT NULL DEFAULT '',
    deploy_hook_url TEXT NOT NULL DEFAULT '',
    web_analytics_token TEXT NOT NULL DEFAULT '',
    analytics_json TEXT NOT NULL DEFAULT '{}',
    custom_pages_json TEXT NOT NULL DEFAULT '{}',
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
  )`,
  `CREATE TABLE IF NOT EXISTS routes (
    id TEXT PRIMARY KEY,
    domain TEXT NOT NULL,
    source TEXT NOT NULL,
    source_lower TEXT NOT NULL,
    target TEXT NOT NULL,
    status INTEGER NOT NULL DEFAULT 302,
    enabled INTEGER NOT NULL DEFAULT 1,
    track_clicks INTEGER NOT NULL DEFAULT 0,
    note TEXT NOT NULL DEFAULT '',
    tags_json TEXT NOT NULL DEFAULT '[]',
    expires_at TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(domain, source_lower)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_routes_domain_sort ON routes(domain, sort_order)`,
  `CREATE TABLE IF NOT EXISTS cards (
    domain TEXT NOT NULL,
    slug TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 1,
    config_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (domain, slug)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_cards_domain ON cards(domain)`,
  `CREATE TABLE IF NOT EXISTS system_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    config_json TEXT NOT NULL DEFAULT '{}',
    updated_at TEXT NOT NULL,
    updated_by TEXT
  )`,
]

const initializedDatabases = new WeakSet<object>()

function generateRuleId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().slice(0, 12)
  }
  return `r_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

function formatRevisionTag(revision: number): string {
  return `rev:${revision}`
}

function parseAnalyticsJson(raw?: string | null): Partial<DomainAnalytics> | null {
  if (!raw || typeof raw !== 'string') return null
  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? (parsed as Partial<DomainAnalytics>) : null
  }
  catch {
    return null
  }
}

function parseCustomPagesJson(raw?: string | null): DomainCustomPages {
  if (!raw || typeof raw !== 'string') return createDefaultDomainCustomPages()
  try {
    const parsed = JSON.parse(raw)
    return domainCustomPagesSchema.parse(parsed && typeof parsed === 'object' ? parsed : {})
  }
  catch {
    return createDefaultDomainCustomPages()
  }
}

export function mapDomainRowToRecord(row: DomainRow): DomainConfigRecord {
  const resolvedAnalytics = resolveDomainAnalytics(
    parseAnalyticsJson(row.analytics_json),
    row.web_analytics_token ?? '',
  )
  const resolvedCustomPages = parseCustomPagesJson(row.custom_pages_json)
  return domainConfigRecordSchema.parse({
    domain: row.domain,
    displayName: row.display_name,
    workerName: row.worker_name ?? '',
    cfAccountId: row.cf_account_id ?? '',
    deployHookUrl: row.deploy_hook_url ?? '',
    webAnalyticsToken: resolvedAnalytics.cloudflare.token,
    analytics: resolvedAnalytics,
    customPages: resolvedCustomPages,
    defaultRedirectStatus: Number(row.default_redirect_status),
    homeMode: row.home_mode,
    homeRedirectUrl: row.home_redirect_url ?? undefined,
    homeCardSlug: row.home_card_slug ?? undefined,
    cacheMaxAgeSeconds: Number(row.cache_max_age_seconds),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  })
}

export function mapRouteRowToRule(row: RouteRow): RedirectRule {
  let tags: string[] = []
  try {
    const parsed = JSON.parse(row.tags_json)
    if (Array.isArray(parsed)) tags = parsed.filter((t): t is string => typeof t === 'string')
  }
  catch {
    tags = []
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
}

export function mapCardRowToConfig(row: CardRow): CardConfig {
  return cardConfigSchema.parse(JSON.parse(row.config_json))
}

export class D1ConfigStore {
  constructor(private readonly db: D1DatabaseLike) {}

  async ensureSchema(): Promise<void> {
    if (initializedDatabases.has(this.db)) return
    await this.db.batch(INIT_SCHEMA_STATEMENTS.map(sql => this.db.prepare(sql)))
    const [{ results: routeCols }, { results: domainCols }] = await Promise.all([
      this.db.prepare('PRAGMA table_info(routes)').all<{ name: string }>(),
      this.db.prepare('PRAGMA table_info(domains)').all<{ name: string }>(),
    ])
    if (!routeCols.some(c => c.name === 'track_clicks')) {
      await this.db
        .prepare('ALTER TABLE routes ADD COLUMN track_clicks INTEGER NOT NULL DEFAULT 0')
        .run()
    }
    if (!domainCols.some(c => c.name === 'analytics_json')) {
      await this.db
        .prepare(`ALTER TABLE domains ADD COLUMN analytics_json TEXT NOT NULL DEFAULT '{}'`)
        .run()
    }
    if (!domainCols.some(c => c.name === 'custom_pages_json')) {
      await this.db
        .prepare(`ALTER TABLE domains ADD COLUMN custom_pages_json TEXT NOT NULL DEFAULT '{}'`)
        .run()
    }
    if (!domainCols.some(c => c.name === 'cf_account_id')) {
      await this.db
        .prepare(`ALTER TABLE domains ADD COLUMN cf_account_id TEXT NOT NULL DEFAULT ''`)
        .run()
    }
    initializedDatabases.add(this.db)
  }

  private async ensureDomainRowExists(domain: string, actor: string): Promise<DomainRow> {
    await this.ensureSchema()
    const existing = await this.db
      .prepare('SELECT * FROM domains WHERE domain = ? LIMIT 1')
      .bind(domain)
      .first<DomainRow>()
    if (existing) return existing

    const now = new Date().toISOString()
    await this.db
      .prepare(`
        INSERT OR IGNORE INTO domains (
          domain, display_name, worker_name, cf_account_id, deploy_hook_url, web_analytics_token, analytics_json,
          custom_pages_json, default_redirect_status, home_mode, home_redirect_url, home_card_slug,
          cache_max_age_seconds, revision, last_modified_at, last_modified_by,
          last_published_revision, last_publish_status, created_at, updated_at
        ) VALUES (?, ?, '', '', '', '', '{}', '{}', 302, 'landing', NULL, NULL, 60, 0, ?, ?, 0, 'idle', ?, ?)
      `)
      .bind(domain, domain, now, actor, now, now)
      .run()

    const created = await this.db
      .prepare('SELECT * FROM domains WHERE domain = ? LIMIT 1')
      .bind(domain)
      .first<DomainRow>()
    if (!created) {
      throw createError({ statusCode: 500, statusMessage: 'Internal Server Error', message: '无法初始化域名记录' })
    }
    return created
  }

  // ---- Domain Registry ----

  async listDomains(): Promise<DomainConfigRecord[]> {
    await this.ensureSchema()
    const { results } = await this.db
      .prepare('SELECT * FROM domains ORDER BY domain ASC')
      .all<DomainRow>()
    return results.map(mapDomainRowToRecord)
  }

  async getDomain(rawDomain: string): Promise<DomainConfigRecord | null> {
    await this.ensureSchema()
    const domain = domainSchema.parse(rawDomain)
    const row = await this.db
      .prepare('SELECT * FROM domains WHERE domain = ? LIMIT 1')
      .bind(domain)
      .first<DomainRow>()
    return row ? mapDomainRowToRecord(row) : null
  }

  async upsertDomain(input: z.input<typeof domainConfigInputSchema>, actor: string): Promise<DomainConfigRecord> {
    await this.ensureSchema()
    const parsed = domainConfigInputSchema.parse(input)
    const now = new Date().toISOString()

    const existing = await this.db
      .prepare('SELECT * FROM domains WHERE domain = ? LIMIT 1')
      .bind(parsed.domain)
      .first<DomainRow>()

    // Preserve existing deployHookUrl if omitted (undefined); allow explicit "" to clear it
    const resolvedHookUrl = parsed.deployHookUrl === undefined
      ? (existing?.deploy_hook_url ?? '')
      : parsed.deployHookUrl

    const existingAnalytics = existing ? parseAnalyticsJson(existing.analytics_json) : null
    let resolvedAnalytics: DomainAnalytics
    if (parsed.analytics !== undefined) {
      const syncedCfToken = parsed.analytics.cloudflare.token.trim() || parsed.webAnalyticsToken.trim()
      resolvedAnalytics = resolveDomainAnalytics(
        {
          ...parsed.analytics,
          cloudflare: { token: syncedCfToken },
        },
        syncedCfToken,
      )
    }
    else {
      // Legacy payload omitting `analytics`: preserve non-Cloudflare providers while syncing webAnalyticsToken
      const legacyCfToken = parsed.webAnalyticsToken.trim()
      resolvedAnalytics = resolveDomainAnalytics(
        {
          ...(existingAnalytics ?? {}),
          cloudflare: { token: legacyCfToken },
        },
        '',
      )
    }

    const resolvedWebAnalyticsToken = resolvedAnalytics.cloudflare.token
    const analyticsJson = JSON.stringify(resolvedAnalytics)
    const resolvedCustomPages = parsed.customPages !== undefined
      ? domainCustomPagesSchema.parse(parsed.customPages)
      : (existing ? parseCustomPagesJson(existing.custom_pages_json) : createDefaultDomainCustomPages())
    const customPagesJson = JSON.stringify(resolvedCustomPages)

    if (existing) {
      await this.db
        .prepare(`
          UPDATE domains SET
            display_name = ?,
            worker_name = ?,
            cf_account_id = ?,
            deploy_hook_url = ?,
            web_analytics_token = ?,
            analytics_json = ?,
            custom_pages_json = ?,
            default_redirect_status = ?,
            home_mode = ?,
            home_redirect_url = ?,
            home_card_slug = ?,
            cache_max_age_seconds = ?,
            revision = revision + 1,
            last_modified_at = ?,
            last_modified_by = ?,
            updated_at = ?
          WHERE domain = ?
        `)
        .bind(
          parsed.displayName,
          parsed.workerName ?? '',
          parsed.cfAccountId ?? '',
          resolvedHookUrl,
          resolvedWebAnalyticsToken,
          analyticsJson,
          customPagesJson,
          parsed.defaultRedirectStatus,
          parsed.homeMode,
          parsed.homeRedirectUrl ?? null,
          parsed.homeCardSlug ?? null,
          parsed.cacheMaxAgeSeconds,
          now,
          actor,
          now,
          parsed.domain,
        )
        .run()
    }
    else {
      await this.db
        .prepare(`
          INSERT INTO domains (
            domain, display_name, worker_name, cf_account_id, deploy_hook_url, web_analytics_token, analytics_json,
            custom_pages_json, default_redirect_status, home_mode, home_redirect_url, home_card_slug,
            cache_max_age_seconds, revision, last_modified_at, last_modified_by,
            last_published_revision, last_publish_status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, 0, 'idle', ?, ?)
        `)
        .bind(
          parsed.domain,
          parsed.displayName,
          parsed.workerName ?? '',
          parsed.cfAccountId ?? '',
          resolvedHookUrl,
          resolvedWebAnalyticsToken,
          analyticsJson,
          customPagesJson,
          parsed.defaultRedirectStatus,
          parsed.homeMode,
          parsed.homeRedirectUrl ?? null,
          parsed.homeCardSlug ?? null,
          parsed.cacheMaxAgeSeconds,
          now,
          actor,
          now,
          now,
        )
        .run()
    }

    const updated = await this.getDomain(parsed.domain)
    if (!updated) {
      throw createError({ statusCode: 500, statusMessage: 'Internal Server Error', message: '域名保存失败' })
    }
    return updated
  }

  async setDomainWorkerName(rawDomain: string, workerName: string): Promise<void> {
    await this.ensureSchema()
    const domain = domainSchema.parse(rawDomain)
    await this.db
      .prepare('UPDATE domains SET worker_name = ? WHERE domain = ?')
      .bind(workerName.trim(), domain)
      .run()
  }

  async deleteDomain(rawDomain: string): Promise<void> {
    await this.ensureSchema()
    const domain = domainSchema.parse(rawDomain)
    const existing = await this.db
      .prepare('SELECT domain FROM domains WHERE domain = ? LIMIT 1')
      .bind(domain)
      .first<{ domain: string }>()
    if (!existing) {
      throw createError({ statusCode: 404, statusMessage: 'Not Found', message: `域名 ${domain} 不存在` })
    }
    await this.db.prepare('DELETE FROM domains WHERE domain = ?').bind(domain).run()
  }

  // ---- Redirect Routes ----

  async getRoutes(rawDomain: string): Promise<{ data: DomainRoutesFile, etag: string | null }> {
    await this.ensureSchema()
    const domain = domainSchema.parse(rawDomain)
    const [domainRow, { results }] = await Promise.all([
      this.db.prepare('SELECT revision, updated_at FROM domains WHERE domain = ? LIMIT 1')
        .bind(domain)
        .first<{ revision: number, updated_at: string }>(),
      this.db.prepare('SELECT * FROM routes WHERE domain = ? ORDER BY sort_order ASC, created_at ASC')
        .bind(domain)
        .all<RouteRow>(),
    ])

    const routes = results.map(mapRouteRowToRule)
    return {
      data: {
        version: 1,
        domain,
        updatedAt: domainRow?.updated_at ?? new Date().toISOString(),
        routes,
      },
      etag: domainRow ? formatRevisionTag(Number(domainRow.revision)) : null,
    }
  }

  async saveRoutes(
    rawDomain: string,
    rawRoutes: RedirectRuleInput[],
    actor: string,
    expectedEtag?: string | null,
  ): Promise<{ data: DomainRoutesFile, etag: string, warnings: string[] }> {
    const domain = domainSchema.parse(rawDomain)
    const domainRow = await this.ensureDomainRowExists(domain, actor)
    const currentRevision = Number(domainRow.revision)
    const currentEtag = formatRevisionTag(currentRevision)

    if (expectedEtag && expectedEtag !== currentEtag) {
      throw createError({
        statusCode: 409,
        statusMessage: 'Conflict',
        message: '跳转规则已被其他管理员修改，请先刷新再保存（版本冲突）',
      })
    }

    const now = new Date().toISOString()
    const existingRoutes = (await this.getRoutes(domain)).data.routes
    const prevById = new Map(existingRoutes.map(r => [r.id, r]))

    const validatedRules: RedirectRule[] = rawRoutes.map((item) => {
      const parsed = redirectRuleInputSchema.parse(item)
      const id = parsed.id || generateRuleId()
      const prev = prevById.get(id)
      return {
        ...parsed,
        id,
        createdAt: prev?.createdAt ?? now,
        updatedAt: now,
      }
    })

    // Cross-validate against existing enabled cards and Cloudflare `_redirects` limits before committing
    const cards = await this.listCards(domain)
    const domainRecord = mapDomainRowToRecord(domainRow)
    const check = generateRedirectsFile(validatedRules, {
      domain,
      cardSlugs: cards.filter(c => c.enabled).map(c => c.slug),
      homeMode: domainRecord.homeMode,
      homeRedirectUrl: domainRecord.homeRedirectUrl,
      homeRedirectStatus: domainRecord.defaultRedirectStatus,
      webAnalyticsToken: domainRecord.webAnalyticsToken,
      analytics: domainRecord.analytics,
    })

    if (check.errors.length > 0) {
      throw createError({
        statusCode: 422,
        statusMessage: 'Unprocessable Entity',
        message: check.errors[0]!.message,
        data: { errors: check.errors },
      })
    }

    const nextRevision = currentRevision + 1
    const statements = [
      this.db.prepare('DELETE FROM routes WHERE domain = ?').bind(domain),
      ...validatedRules.map((rule, idx) =>
        this.db.prepare(`
          INSERT INTO routes (
            id, domain, source, source_lower, target, status, enabled, track_clicks,
            note, tags_json, expires_at, sort_order, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).bind(
          rule.id,
          domain,
          rule.source,
          rule.source.toLowerCase(),
          rule.target,
          rule.status,
          rule.enabled ? 1 : 0,
          rule.trackClicks ? 1 : 0,
          rule.note ?? '',
          JSON.stringify(rule.tags ?? []),
          rule.expiresAt ?? null,
          idx,
          rule.createdAt,
          rule.updatedAt,
        ),
      ),
      this.db.prepare(`
        UPDATE domains SET
          revision = ?,
          last_modified_at = ?,
          last_modified_by = ?,
          updated_at = ?
        WHERE domain = ? AND revision = ?
      `).bind(nextRevision, now, actor, now, domain, currentRevision),
    ]

    await this.db.batch(statements)

    return {
      data: {
        version: 1,
        domain,
        updatedAt: now,
        routes: validatedRules,
      },
      etag: formatRevisionTag(nextRevision),
      warnings: check.warnings,
    }
  }

  // ---- Aggregator Cards ----

  async listCards(rawDomain: string): Promise<CardConfig[]> {
    await this.ensureSchema()
    const domain = domainSchema.parse(rawDomain)
    const { results } = await this.db
      .prepare('SELECT * FROM cards WHERE domain = ? ORDER BY slug ASC')
      .bind(domain)
      .all<CardRow>()
    return results.map(mapCardRowToConfig)
  }

  async getCard(rawDomain: string, rawSlug: string): Promise<CardConfig | null> {
    await this.ensureSchema()
    const domain = domainSchema.parse(rawDomain)
    const slug = cardSlugSchema.parse(rawSlug)
    const row = await this.db
      .prepare('SELECT * FROM cards WHERE domain = ? AND slug = ? LIMIT 1')
      .bind(domain, slug)
      .first<CardRow>()
    return row ? mapCardRowToConfig(row) : null
  }

  async saveCard(
    rawDomain: string,
    input: CardInputRaw,
    actor: string,
    originalSlug?: string,
  ): Promise<CardConfig> {
    const domain = domainSchema.parse(rawDomain)
    const parsed = cardInputSchema.parse(input)
    await this.ensureDomainRowExists(domain, actor)
    const now = new Date().toISOString()

    // Prevent collision with an enabled redirect rule at `/${slug}`
    if (parsed.enabled) {
      const targetPath = `/${parsed.slug}`
      const colliding = await this.db
        .prepare('SELECT source FROM routes WHERE domain = ? AND enabled = 1 AND source_lower = ? LIMIT 1')
        .bind(domain, normalizeRouteSource(targetPath).toLowerCase())
        .first<{ source: string }>()
      if (colliding) {
        throw createError({
          statusCode: 422,
          statusMessage: 'Unprocessable Entity',
          message: `卡片路径 "${targetPath}" 与已启用的短链跳转冲突，请先禁用或修改该短链`,
        })
      }
    }

    const prevKeySlug = originalSlug ? cardSlugSchema.parse(originalSlug) : parsed.slug
    const existing = await this.getCard(domain, prevKeySlug)

    if (originalSlug && prevKeySlug !== parsed.slug) {
      const conflict = await this.db
        .prepare('SELECT slug FROM cards WHERE domain = ? AND LOWER(slug) = LOWER(?) AND slug != ? LIMIT 1')
        .bind(domain, parsed.slug, prevKeySlug)
        .first<{ slug: string }>()
      if (conflict) {
        throw createError({
          statusCode: 409,
          statusMessage: 'Conflict',
          message: `卡片 Slug "${parsed.slug}" 与已有卡片 "${conflict.slug}" 冲突`,
        })
      }
    }
    else if (!originalSlug) {
      const conflict = await this.db
        .prepare('SELECT slug FROM cards WHERE domain = ? AND LOWER(slug) = LOWER(?) AND slug != ? LIMIT 1')
        .bind(domain, parsed.slug, parsed.slug)
        .first<{ slug: string }>()
      if (conflict) {
        throw createError({
          statusCode: 409,
          statusMessage: 'Conflict',
          message: `卡片 Slug "${parsed.slug}" 与已有卡片 "${conflict.slug}" 冲突`,
        })
      }
    }

    const card: CardConfig = {
      ...parsed,
      version: 1,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    }

    const statements = [
      this.db.prepare(`
        INSERT INTO cards (domain, slug, enabled, config_json, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(domain, slug) DO UPDATE SET
          enabled = excluded.enabled,
          config_json = excluded.config_json,
          updated_at = excluded.updated_at
      `).bind(
        domain,
        card.slug,
        card.enabled ? 1 : 0,
        JSON.stringify(card),
        card.createdAt,
        card.updatedAt,
      ),
    ]

    if (originalSlug && prevKeySlug !== parsed.slug) {
      statements.push(
        this.db.prepare('DELETE FROM cards WHERE domain = ? AND slug = ?').bind(domain, prevKeySlug),
      )
    }

    statements.push(
      this.db.prepare(`
        UPDATE domains SET
          revision = revision + 1,
          last_modified_at = ?,
          last_modified_by = ?,
          updated_at = ?
        WHERE domain = ?
      `).bind(now, actor, now, domain),
    )

    await this.db.batch(statements)
    return card
  }

  async deleteCard(rawDomain: string, rawSlug: string, actor: string): Promise<void> {
    await this.ensureSchema()
    const domain = domainSchema.parse(rawDomain)
    const slug = cardSlugSchema.parse(rawSlug)
    const existing = await this.getCard(domain, slug)
    if (!existing) {
      throw createError({ statusCode: 404, statusMessage: 'Not Found', message: `卡片 "/${slug}" 不存在` })
    }

    const now = new Date().toISOString()
    await this.db.batch([
      this.db.prepare('DELETE FROM cards WHERE domain = ? AND slug = ?').bind(domain, slug),
      this.db.prepare(`
        UPDATE domains SET
          revision = revision + 1,
          last_modified_at = ?,
          last_modified_by = ?,
          updated_at = ?
        WHERE domain = ?
      `).bind(now, actor, now, domain),
    ])
  }

  // ---- Publish Metadata ----

  async getMeta(rawDomain: string): Promise<DomainMeta> {
    await this.ensureSchema()
    const domain = normalizeDomain(rawDomain)
    const [domainRow, routeCountRow, cardCountRow] = await Promise.all([
      this.db.prepare('SELECT * FROM domains WHERE domain = ? LIMIT 1').bind(domain).first<DomainRow>(),
      this.db.prepare('SELECT COUNT(*) AS cnt FROM routes WHERE domain = ?').bind(domain).first<{ cnt: number }>(),
      this.db.prepare('SELECT COUNT(*) AS cnt FROM cards WHERE domain = ?').bind(domain).first<{ cnt: number }>(),
    ])

    if (!domainRow) {
      return domainMetaSchema.parse({
        domain,
        routeCount: Number(routeCountRow?.cnt ?? 0),
        cardCount: Number(cardCountRow?.cnt ?? 0),
      })
    }

    return domainMetaSchema.parse({
      domain,
      revision: Number(domainRow.revision),
      lastModifiedAt: domainRow.last_modified_at,
      lastModifiedBy: domainRow.last_modified_by,
      lastPublishedRevision: Number(domainRow.last_published_revision),
      lastPublishedAt: domainRow.last_published_at,
      lastPublishedBy: domainRow.last_published_by,
      lastPublishStatus: domainRow.last_publish_status,
      lastPublishMessage: domainRow.last_publish_message,
      routeCount: Number(routeCountRow?.cnt ?? 0),
      cardCount: Number(cardCountRow?.cnt ?? 0),
    })
  }

  async recordPublishResult(
    rawDomain: string,
    params: {
      status: 'triggered' | 'failed'
      message: string
      publishedRevision?: number
      actor: string
    },
  ): Promise<DomainMeta> {
    const domain = domainSchema.parse(rawDomain)
    const current = await this.ensureDomainRowExists(domain, params.actor)
    const now = new Date().toISOString()

    if (params.status === 'triggered') {
      const targetRev = params.publishedRevision ?? Number(current.revision)
      await this.db.prepare(`
        UPDATE domains SET
          last_published_revision = ?,
          last_published_at = ?,
          last_published_by = ?,
          last_publish_status = 'triggered',
          last_publish_message = ?
        WHERE domain = ?
      `).bind(targetRev, now, params.actor, params.message, domain).run()
    }
    else {
      await this.db.prepare(`
        UPDATE domains SET
          last_publish_status = 'failed',
          last_publish_message = ?
        WHERE domain = ?
      `).bind(params.message, domain).run()
    }

    return this.getMeta(domain)
  }

  // ---- Global System Settings (Zero Trust Access, Default Policies & Analytics) ----

  async getSystemSettings(): Promise<SystemSettingsRecord> {
    await this.ensureSchema()
    const row = await this.db
      .prepare('SELECT id, config_json, updated_at, updated_by FROM system_settings WHERE id = 1 LIMIT 1')
      .first<SystemSettingsRow>()
    if (!row) {
      return createDefaultSystemSettings()
    }
    return parseSystemSettingsJson(row.config_json, {
      updatedAt: row.updated_at,
      updatedBy: row.updated_by,
    })
  }

  async saveSystemSettings(input: SystemSettingsInput, actor: string): Promise<SystemSettingsRecord> {
    await this.ensureSchema()
    const parsed = systemSettingsInputSchema.parse(input)
    const existing = await this.getSystemSettings()
    const resolvedDeployToken = parsed.cfDeployApiToken === undefined
      ? (existing.cfDeployApiToken ?? '')
      : parsed.cfDeployApiToken

    const now = new Date().toISOString()
    const merged = {
      ...parsed,
      cfDeployApiToken: resolvedDeployToken,
      mcpTokenHash: existing.mcpTokenHash ?? '',
      mcpTokenPreview: existing.mcpTokenPreview ?? '',
    }
    const configJson = JSON.stringify(merged)
    const nextRecord = parseSystemSettingsJson(configJson, {
      updatedAt: now,
      updatedBy: actor,
    })

    const publishDefaultsChanged = existing.defaultRedirectStatus !== nextRecord.defaultRedirectStatus
      || existing.defaultCacheMaxAgeSeconds !== nextRecord.defaultCacheMaxAgeSeconds
      || JSON.stringify(existing.defaultAnalytics) !== JSON.stringify(nextRecord.defaultAnalytics)

    const statements = [
      this.db
        .prepare(`
          INSERT INTO system_settings (id, config_json, updated_at, updated_by)
          VALUES (1, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            config_json = excluded.config_json,
            updated_at = excluded.updated_at,
            updated_by = excluded.updated_by
        `)
        .bind(configJson, now, actor),
    ]

    if (publishDefaultsChanged) {
      statements.push(
        this.db
          .prepare(`
            UPDATE domains SET
              revision = revision + 1,
              last_modified_at = ?,
              last_modified_by = ?,
              updated_at = ?
          `)
          .bind(now, actor, now),
      )
    }

    await this.db.batch(statements)

    return nextRecord
  }

  async setMcpToken(hash: string, preview: string, actor: string): Promise<SystemSettingsRecord> {
    await this.ensureSchema()
    const existing = await this.getSystemSettings()
    const now = new Date().toISOString()
    const { updatedAt: _uAt, updatedBy: _uBy, ...rest } = existing
    const configJson = JSON.stringify({
      ...rest,
      mcpEnabled: true,
      mcpTokenHash: hash,
      mcpTokenPreview: preview,
    })

    await this.db
      .prepare(`
        INSERT INTO system_settings (id, config_json, updated_at, updated_by)
        VALUES (1, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          config_json = excluded.config_json,
          updated_at = excluded.updated_at,
          updated_by = excluded.updated_by
      `)
      .bind(configJson, now, actor)
      .run()

    return parseSystemSettingsJson(configJson, {
      updatedAt: now,
      updatedBy: actor,
    })
  }

  async clearMcpToken(actor: string): Promise<SystemSettingsRecord> {
    await this.ensureSchema()
    const existing = await this.getSystemSettings()
    const now = new Date().toISOString()
    const { updatedAt: _uAt, updatedBy: _uBy, ...rest } = existing
    const configJson = JSON.stringify({
      ...rest,
      mcpTokenHash: '',
      mcpTokenPreview: '',
    })

    await this.db
      .prepare(`
        INSERT INTO system_settings (id, config_json, updated_at, updated_by)
        VALUES (1, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          config_json = excluded.config_json,
          updated_at = excluded.updated_at,
          updated_by = excluded.updated_by
      `)
      .bind(configJson, now, actor)
      .run()

    return parseSystemSettingsJson(configJson, {
      updatedAt: now,
      updatedBy: actor,
    })
  }
}
