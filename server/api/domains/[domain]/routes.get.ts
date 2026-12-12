import { defineEventHandler } from 'h3'
import { getStore, getValidatedDomainParam } from '../../../utils/api-helpers'
import { generateRedirectsFile } from '../../../../shared/utils/cloudflare-artifacts'

export default defineEventHandler(async (event) => {
  const domain = getValidatedDomainParam(event)
  const store = getStore(event)

  const [{ data, etag }, cards, domainConfig, meta] = await Promise.all([
    store.getRoutes(domain),
    store.listCards(domain),
    store.getDomain(domain),
    store.getMeta(domain),
  ])

  const preview = generateRedirectsFile(data.routes, {
    domain,
    cardSlugs: cards.filter(c => c.enabled).map(c => c.slug),
    homeMode: domainConfig?.homeMode,
    homeRedirectUrl: domainConfig?.homeRedirectUrl,
  })

  return {
    data,
    etag,
    meta,
    stats: {
      staticCount: preview.staticCount,
      dynamicCount: preview.dynamicCount,
      skippedDisabledCount: preview.skippedDisabledCount,
      skippedExpiredCount: preview.skippedExpiredCount,
      warnings: preview.warnings,
      errors: preview.errors,
    },
  }
})
