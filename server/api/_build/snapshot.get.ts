import { createError, defineEventHandler } from 'h3'
import {
  buildSnapshotSchema,
  createDefaultDomainCustomPages,
  type BuildSnapshot,
} from '../../../shared/schemas/domain'
import { createDefaultDomainAnalytics } from '../../../shared/utils/analytics'

const EMPTY_SNAPSHOT: BuildSnapshot = {
  generatedAt: new Date(0).toISOString(),
  source: 'empty',
  domain: 'example.com',
  domainConfig: {
    domain: 'example.com',
    displayName: 'Redirector',
    workerName: '',
    cfAccountId: '',
    webAnalyticsToken: '',
    analytics: createDefaultDomainAnalytics(),
    customPages: createDefaultDomainCustomPages(),
    defaultRedirectStatus: 302,
    homeMode: 'landing',
    cacheMaxAgeSeconds: 60,
    createdAt: new Date(0).toISOString(),
    updatedAt: new Date(0).toISOString(),
    hasDeployHook: false,
  },
  routes: [],
  cards: [],
}

/**
 * Prerender-only endpoint used during `nuxt build` to read `.build-data/snapshot.json`
 * synced from R2 by `scripts/sync-r2.ts`. Blocked with 404 at runtime by `server/middleware/auth.ts`.
 */
export default defineEventHandler(async (): Promise<BuildSnapshot> => {
  if (!import.meta.prerender && process.env.NITRO_PRERENDER !== 'true') {
    throw createError({ statusCode: 404, statusMessage: 'Not Found' })
  }

  try {
    const [{ readFile }, { resolve }] = await Promise.all([
      import('node:fs/promises'),
      import('node:path'),
    ])
    const snapshotPath = resolve(process.cwd(), '.build-data/snapshot.json')
    const raw = await readFile(snapshotPath, 'utf8')
    return buildSnapshotSchema.parse(JSON.parse(raw))
  }
  catch {
    return EMPTY_SNAPSHOT
  }
})
