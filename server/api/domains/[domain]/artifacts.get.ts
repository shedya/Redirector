import { defineEventHandler } from 'h3'
import { getStore, getValidatedDomainParam } from '../../../utils/api-helpers'
import { mergeDomainAnalytics } from '../../../../shared/utils/analytics'
import {
  buildCloudflareTrackingRewriteRules,
  generateHeadersFile,
  generateRedirectsFile,
} from '../../../../shared/utils/cloudflare-artifacts'

export default defineEventHandler(async (event) => {
  const domain = getValidatedDomainParam(event)
  const store = getStore(event)

  const [{ data: routesFile }, cards, domainRecord, meta, systemSettings] = await Promise.all([
    store.getRoutes(domain),
    store.listCards(domain),
    store.getDomain(domain),
    store.getMeta(domain),
    store.getSystemSettings(),
  ])

  const effectiveAnalytics = mergeDomainAnalytics(
    systemSettings.defaultAnalytics,
    domainRecord?.analytics,
    domainRecord?.webAnalyticsToken,
  )

  const enabledCards = cards.filter(c => c.enabled)
  const redirects = generateRedirectsFile(routesFile.routes, {
    domain,
    cardSlugs: enabledCards.map(c => c.slug),
    homeMode: domainRecord?.homeMode,
    homeRedirectUrl: domainRecord?.homeRedirectUrl,
    homeRedirectStatus: domainRecord?.defaultRedirectStatus ?? systemSettings.defaultRedirectStatus,
    webAnalyticsToken: effectiveAnalytics.cloudflare.token,
    analytics: effectiveAnalytics,
  })

  const headers = generateHeadersFile({
    domain,
    cacheMaxAgeSeconds: domainRecord?.cacheMaxAgeSeconds ?? systemSettings.defaultCacheMaxAgeSeconds,
    enableAdmin: true,
  })

  return {
    domain,
    meta,
    hasUnpublishedChanges: meta.revision > meta.lastPublishedRevision,
    redirects,
    headers,
    effectiveAnalytics,
    prerenderedCards: enabledCards.map(c => `/${c.slug}/index.html`),
    trackingRewriteRules: buildCloudflareTrackingRewriteRules(domain),
  }
})
