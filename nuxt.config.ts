import { existsSync, readFileSync } from 'node:fs'
import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { buildSnapshotSchema, type BuildSnapshot } from './shared/schemas/domain'
import { resolveDomainAnalytics } from './shared/utils/analytics'
import {
  generateHeadersFile,
  generateRedirectsFile,
  generateTrackingRedirectHtml,
} from './shared/utils/cloudflare-artifacts'

function loadBuildSnapshotSync(): BuildSnapshot | null {
  const snapshotPath = resolve(process.cwd(), '.build-data/snapshot.json')
  if (!existsSync(snapshotPath)) return null
  try {
    const raw = readFileSync(snapshotPath, 'utf8')
    return buildSnapshotSchema.parse(JSON.parse(raw))
  }
  catch (err) {
    console.warn('[nuxt.config] Failed to parse .build-data/snapshot.json:', err)
    return null
  }
}

const snapshot = loadBuildSnapshotSync()
const enableAdmin = process.env.ENABLE_ADMIN !== 'false'
const siteDomain = snapshot?.domain || process.env.SITE_DOMAIN?.trim() || 'example.com'
const enabledCards = (snapshot?.cards ?? []).filter(c => c.enabled)

const adminRoutes = enableAdmin
  ? ['/admin', '/admin/routes', '/admin/cards', '/admin/domains', '/admin/settings']
  : []

const prerenderRoutes = [
  '/',
  '/404',
  ...enabledCards.map(c => `/${c.slug}`),
  ...adminRoutes,
]

const routeRules: Record<string, Record<string, unknown>> = {
  '/': { prerender: true },
  '/404': { prerender: true },
  '/api/**': {
    headers: {
      'Cache-Control': 'no-store',
    },
  },
}

for (const card of enabledCards) {
  routeRules[`/${card.slug}`] = { prerender: true }
}

if (enableAdmin) {
  routeRules['/admin/**'] = { ssr: false }
  for (const route of adminRoutes) {
    routeRules[route] = { ssr: false, prerender: true }
  }
}

export default defineNuxtConfig({
  compatibilityDate: '2026-12-11',
  devtools: { enabled: false },
  modules: ['@nuxt/ui'],
  css: ['~/assets/css/main.css'],
  ignore: enableAdmin
    ? []
    : [
        'app/layouts/admin.vue',
        'app/pages/admin/**',
      ],

  ui: {
    fonts: false,
  },

  icon: {
    serverBundle: 'local',
    clientBundle: {
      scan: true,
      includeCustomCollections: true,
      icons: [
        'lucide:arrow-up-right',
        'lucide:globe',
        'lucide:book-open',
        'lucide:shopping-bag',
        'lucide:play-circle',
        'lucide:mail',
        'lucide:sparkles',
        'lucide:download',
        'lucide:calendar',
        'lucide:chevron-right',
        'lucide:waypoints',
        'lucide:shield-check',
        'lucide:arrow-left',
        'lucide:code',
        'lucide:zap',
        'lucide:copy',
        'lucide:rocket',
        'lucide:layout-grid',
        'lucide:terminal',
        'lucide:mouse-pointer-click',
        'lucide:blocks',
        'lucide:braces',
        'lucide:wrench',
        'lucide:wand-sparkles',
        'lucide:disc-3',
        'lucide:headphones',
        'lucide:music',
        'lucide:play',
        'lucide:pause',
        'simple-icons:github',
        'simple-icons:x',
        'simple-icons:youtube',
        'simple-icons:youtubemusic',
        'simple-icons:applemusic',
        'simple-icons:itunes',
        'simple-icons:spotify',
        'simple-icons:tidal',
        'simple-icons:deezer',
        'simple-icons:soundcloud',
        'simple-icons:neteasecloudmusic',
        'simple-icons:applepodcasts',
        'simple-icons:bilibili',
        'simple-icons:telegram',
        'simple-icons:discord',
        'simple-icons:instagram',
        'simple-icons:tiktok',
        'simple-icons:linkedin',
        'simple-icons:wechat',
      ],
    },
  },

  runtimeConfig: {
    public: {
      siteDomain,
      enableAdmin,
      webAnalyticsToken: snapshot?.domainConfig.webAnalyticsToken || process.env.CF_WEB_ANALYTICS_TOKEN || '',
    },
  },

  routeRules,

  nitro: {
    preset: 'cloudflare_module',
    cloudflare: {
      deployConfig: true,
      nodeCompat: true,
    },
    prerender: {
      crawlLinks: false,
      failOnError: true,
      routes: prerenderRoutes,
    },
  },

  hooks: {
    'pages:extend'(pages) {
      if (!enableAdmin) {
        for (let i = pages.length - 1; i >= 0; i--) {
          if (pages[i]?.path === '/admin' || pages[i]?.path.startsWith('/admin/')) {
            pages.splice(i, 1)
          }
        }
      }
    },
    'nitro:init'(nitro) {
      nitro.hooks.hook('compiled', async () => {
        const publicDir = nitro.options.output.publicDir
        const serverDir = nitro.options.output.serverDir
        const latestSnapshot = loadBuildSnapshotSync() ?? snapshot
        const effectiveDomain = latestSnapshot?.domain || siteDomain
        const effectiveCards = (latestSnapshot?.cards ?? []).filter(c => c.enabled)

        const resolvedAnalytics = resolveDomainAnalytics(
          latestSnapshot?.domainConfig.analytics,
          latestSnapshot?.domainConfig.webAnalyticsToken?.trim()
            || process.env.CF_WEB_ANALYTICS_TOKEN?.trim()
            || '',
        )

        // 1. Emit deterministic Cloudflare `_redirects` (static rules before dynamic rules)
        const redirects = generateRedirectsFile(latestSnapshot?.routes ?? [], {
          domain: effectiveDomain,
          cardSlugs: effectiveCards.map(c => c.slug),
          homeMode: latestSnapshot?.domainConfig.homeMode,
          homeRedirectUrl: latestSnapshot?.domainConfig.homeRedirectUrl,
          homeRedirectStatus: latestSnapshot?.domainConfig.defaultRedirectStatus,
          webAnalyticsToken: resolvedAnalytics.cloudflare.token,
          analytics: resolvedAnalytics,
        })
        if (redirects.errors.length > 0) {
          throw new Error(
            `Failed to generate _redirects: ${redirects.errors.map(e => e.message).join('; ')}`,
          )
        }
        await writeFile(join(publicDir, '_redirects'), redirects.content, 'utf8')

        // 1b. Emit ultra-lightweight standalone `<source>.html` pages for browser UA tracking (Scheme A:
        //     browsers hit `<source>.html` directly as HTTP 200 with clean URL & 0 extra redirects;
        //     curl/bots rewrite to `/_r<source>` and receive native 301/302/307/308 in 1 hop).
        const resolvedPublicDir = resolve(publicDir)
        await rm(resolve(resolvedPublicDir, '_t'), { recursive: true, force: true })
        for (const item of redirects.trackedRoutes) {
          const relSegments = item.outputFile.split('/').filter(Boolean)
          const targetHtmlPath = resolve(resolvedPublicDir, ...relSegments)
          if (!targetHtmlPath.startsWith(`${resolvedPublicDir}/`)) {
            throw new Error(`Unsafe tracking output path: ${item.outputFile}`)
          }
          if (existsSync(targetHtmlPath)) {
            throw new Error(`Tracking page "${item.outputFile}" collides with an existing static asset`)
          }
          await mkdir(dirname(targetHtmlPath), { recursive: true })
          const html = generateTrackingRedirectHtml({
            source: item.source,
            target: item.target,
            domain: effectiveDomain,
            webAnalyticsToken: resolvedAnalytics.cloudflare.token,
            analytics: resolvedAnalytics,
          })
          await writeFile(targetHtmlPath, html, 'utf8')
        }

        // 2. Emit clean `_headers` with `! Cache-Control` detach guards (fixes CF stacked header bug)
        const headers = generateHeadersFile({
          domain: effectiveDomain,
          cacheMaxAgeSeconds: latestSnapshot?.domainConfig.cacheMaxAgeSeconds ?? 60,
          enableAdmin,
        })
        if (headers.errors.length > 0) {
          throw new Error(`Failed to generate _headers: ${headers.errors.join('; ')}`)
        }
        await writeFile(join(publicDir, '_headers'), headers.content, 'utf8')

        // 3. Ensure static 404.html exists at root of static assets for `not_found_handling: "404-page"`
        const root404 = join(publicDir, '404.html')
        const prerendered404 = join(publicDir, '404', 'index.html')
        if (existsSync(prerendered404)) {
          await copyFile(prerendered404, root404)
        }

        // 3b. When building a public site with homeMode='404' or 'redirect', omit /index.html so
        //     Cloudflare Static Assets serves real HTTP 404 (via /404.html) or edge `_redirects`.
        const effectiveHomeMode = latestSnapshot?.domainConfig.homeMode
        if (!enableAdmin && (effectiveHomeMode === '404' || effectiveHomeMode === 'redirect')) {
          await rm(join(publicDir, 'index.html'), { force: true })
        }

        // 4. Patch Nitro-generated `.output/server/wrangler.json`:
        //    - When ENABLE_ADMIN=false (public shortlink/card domains): emit a PURE Assets-Only Worker
        //      with NO `main` script and NO bindings. Physically impossible for ANY public request
        //      (_redirects, cards, or bot 404 scans) to ever invoke or bill Workers!
        //    - When ENABLE_ADMIN=true (Zero Trust protected admin Worker): route ONLY `/api` & `/api/*`
        //      to the Worker and serve static assets / 404.html at the edge.
        const wranglerJsonPath = join(serverDir, 'wrangler.json')
        if (existsSync(wranglerJsonPath)) {
          const wranglerConfig = JSON.parse(await readFile(wranglerJsonPath, 'utf8')) as Record<string, unknown>

          const resolvedWorkerName = process.env.WORKER_NAME?.trim()
            || (!enableAdmin ? latestSnapshot?.domainConfig.workerName?.trim() : '')
          if (resolvedWorkerName) {
            wranglerConfig.name = resolvedWorkerName
          }

          const existingAssets = (wranglerConfig.assets as Record<string, unknown> | undefined) ?? {}
          const existingVars = (wranglerConfig.vars as Record<string, string> | undefined) ?? {}

          if (!enableAdmin) {
            delete wranglerConfig.main
            delete wranglerConfig.d1_databases
            delete wranglerConfig.r2_buckets
            delete wranglerConfig.vars
            delete wranglerConfig.keep_vars
            delete wranglerConfig.compatibility_flags
            delete wranglerConfig.observability

            wranglerConfig.assets = {
              directory: existingAssets.directory ?? '../public',
              html_handling: 'auto-trailing-slash',
              not_found_handling: '404-page',
            }
          }
          else {
            const PLACEHOLDER_DB_ID = '00000000-0000-0000-0000-000000000000'
            let d1Meta: { databaseId?: string, databaseName?: string } | null = null
            const d1MetaPath = resolve(process.cwd(), '.build-data/d1-meta.json')
            if (existsSync(d1MetaPath)) {
              try {
                d1Meta = JSON.parse(await readFile(d1MetaPath, 'utf8')) as { databaseId?: string, databaseName?: string }
              }
              catch {
                d1Meta = null
              }
            }

            const explicitDbId = process.env.CF_D1_DATABASE_ID?.trim() || ''
            const discoveredDbId = d1Meta?.databaseId?.trim() || ''
            const resolvedDbId = explicitDbId
              || (discoveredDbId && discoveredDbId !== PLACEHOLDER_DB_ID ? discoveredDbId : '')

            if (resolvedDbId && Array.isArray(wranglerConfig.d1_databases)) {
              wranglerConfig.d1_databases = (wranglerConfig.d1_databases as Array<Record<string, unknown>>).map((db) => {
                const currentId = typeof db.database_id === 'string' ? db.database_id.trim() : ''
                if (explicitDbId || !currentId || currentId === PLACEHOLDER_DB_ID) {
                  return {
                    ...db,
                    database_id: resolvedDbId,
                    ...(d1Meta?.databaseName ? { database_name: d1Meta.databaseName } : {}),
                  }
                }
                return db
              })
              console.log(`[redirector] Bound D1 database_id="${resolvedDbId}" in .output/server/wrangler.json`)
            }

            wranglerConfig.assets = {
              ...existingAssets,
              html_handling: 'auto-trailing-slash',
              not_found_handling: '404-page',
              run_worker_first: ['/api', '/api/*'],
            }

            const nextVars: Record<string, string> = {
              ...existingVars,
              ENABLE_ADMIN: 'true',
            }
            if (process.env.SITE_DOMAIN?.trim()) {
              nextVars.SITE_DOMAIN = effectiveDomain
            }
            wranglerConfig.vars = nextVars
          }

          await writeFile(wranglerJsonPath, `${JSON.stringify(wranglerConfig, null, 2)}\n`, 'utf8')
        }
      })
    },
  },
})
