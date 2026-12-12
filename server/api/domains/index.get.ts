import { defineEventHandler } from 'h3'
import { getStore } from '../../utils/api-helpers'
import { getWorkerEnv, parseDeployHooksEnvMap } from '../../utils/cf-env'
import { toPublicDomainConfig } from '../../../shared/schemas/domain'
import { normalizeDomain } from '../../../shared/schemas/common'

export default defineEventHandler(async (event) => {
  const store = getStore(event)
  const env = getWorkerEnv(event)
  const envHooks = parseDeployHooksEnvMap(env.DEPLOY_HOOKS_JSON)
  const domains = await store.listDomains()

  const enriched = await Promise.all(
    domains.map(async (record) => {
      const meta = await store.getMeta(record.domain)
      const publicConfig = toPublicDomainConfig(record, Boolean(envHooks[record.domain]))
      return {
        ...publicConfig,
        meta,
        hasUnpublishedChanges: meta.revision > meta.lastPublishedRevision,
      }
    }),
  )

  return {
    domains: enriched,
    defaultDomain: env.SITE_DOMAIN ? normalizeDomain(env.SITE_DOMAIN) : (enriched[0]?.domain ?? null),
  }
})
