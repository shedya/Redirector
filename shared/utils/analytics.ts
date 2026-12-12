import { safeHttpUrlSchema } from '../schemas/common'
import {
  DEFAULT_PLAUSIBLE_SCRIPT_URL,
  DEFAULT_POSTHOG_API_HOST,
  DEFAULT_UMAMI_SCRIPT_URL,
  GA4_MEASUREMENT_ID_REGEX,
  type DomainAnalytics,
} from '../schemas/domain'

export type AnalyticsProviderId =
  | 'cloudflare'
  | 'posthog'
  | 'umami'
  | 'plausible'
  | 'ga4'
  | 'customBeacon'

export interface EnabledAnalyticsProvider {
  id: AnalyticsProviderId
  label: string
}

export type AnalyticsHeadScript =
  | {
    key?: string
    src: string
    async?: boolean
    defer?: boolean
    'data-cf-beacon'?: string
    'data-website-id'?: string
    'data-domain'?: string
  }
  | {
    key?: string
    textContent: string
  }

export interface ClientAnalyticsBeaconPayload {
  event: 'card_view' | 'card_link_click'
  domain: string
  path: string
  targetUrl?: string
  linkTitle?: string
}

export function isSafeAnalyticsHttpUrl(url: string): boolean {
  return safeHttpUrlSchema.safeParse(url).success
}

export function isValidGa4MeasurementId(id: string): boolean {
  return GA4_MEASUREMENT_ID_REGEX.test(id)
}

function safeInlineJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
}

export function createDefaultDomainAnalytics(cloudflareToken = ''): DomainAnalytics {
  return {
    cloudflare: { token: cloudflareToken.trim() },
    posthog: { apiKey: '', apiHost: DEFAULT_POSTHOG_API_HOST },
    umami: { websiteId: '', scriptUrl: DEFAULT_UMAMI_SCRIPT_URL },
    plausible: { domain: '', scriptUrl: DEFAULT_PLAUSIBLE_SCRIPT_URL },
    ga4: { measurementId: '' },
    customBeacon: { endpointUrl: '' },
  }
}

export function resolveDomainAnalytics(
  analytics?: Partial<DomainAnalytics> | null,
  legacyWebAnalyticsToken?: string,
): DomainAnalytics {
  const cfToken = analytics?.cloudflare?.token?.trim()
    || legacyWebAnalyticsToken?.trim()
    || ''

  const posthogHostRaw = analytics?.posthog?.apiHost?.trim() || DEFAULT_POSTHOG_API_HOST
  const posthogHost = posthogHostRaw.replace(/\/+$/, '') || DEFAULT_POSTHOG_API_HOST

  return {
    cloudflare: {
      token: cfToken,
    },
    posthog: {
      apiKey: analytics?.posthog?.apiKey?.trim() || '',
      apiHost: posthogHost,
    },
    umami: {
      websiteId: analytics?.umami?.websiteId?.trim() || '',
      scriptUrl: analytics?.umami?.scriptUrl?.trim() || DEFAULT_UMAMI_SCRIPT_URL,
    },
    plausible: {
      domain: analytics?.plausible?.domain?.trim() || '',
      scriptUrl: analytics?.plausible?.scriptUrl?.trim() || DEFAULT_PLAUSIBLE_SCRIPT_URL,
    },
    ga4: {
      measurementId: analytics?.ga4?.measurementId?.trim() || '',
    },
    customBeacon: {
      endpointUrl: analytics?.customBeacon?.endpointUrl?.trim() || '',
    },
  }
}

/**
 * Merges global system-default analytics with per-domain overrides.
 * Each provider inherits the global default unless the domain configures its own key/ID/endpoint.
 */
export function mergeDomainAnalytics(
  globalDefaults?: Partial<DomainAnalytics> | null,
  domainOverride?: Partial<DomainAnalytics> | null,
  legacyDomainToken?: string,
): DomainAnalytics {
  const base = resolveDomainAnalytics(globalDefaults)
  const over = resolveDomainAnalytics(domainOverride, legacyDomainToken)

  return {
    cloudflare: {
      token: over.cloudflare.token || base.cloudflare.token,
    },
    posthog: over.posthog.apiKey
      ? over.posthog
      : base.posthog,
    umami: over.umami.websiteId
      ? over.umami
      : base.umami,
    plausible: over.plausible.domain
      ? over.plausible
      : base.plausible,
    ga4: {
      measurementId: over.ga4.measurementId || base.ga4.measurementId,
    },
    customBeacon: {
      endpointUrl: over.customBeacon.endpointUrl || base.customBeacon.endpointUrl,
    },
  }
}

export function listEnabledAnalyticsProviders(
  analytics?: Partial<DomainAnalytics> | null,
  legacyWebAnalyticsToken?: string,
): Array<{ id: AnalyticsProviderId, label: string }> {
  const resolved = resolveDomainAnalytics(analytics, legacyWebAnalyticsToken)
  const providers: Array<{ id: AnalyticsProviderId, label: string }> = []

  if (resolved.cloudflare.token) {
    providers.push({ id: 'cloudflare', label: 'Cloudflare' })
  }
  if (resolved.posthog.apiKey && isSafeAnalyticsHttpUrl(resolved.posthog.apiHost)) {
    providers.push({ id: 'posthog', label: 'PostHog' })
  }
  if (resolved.umami.websiteId && isSafeAnalyticsHttpUrl(resolved.umami.scriptUrl)) {
    providers.push({ id: 'umami', label: 'Umami' })
  }
  if (resolved.plausible.domain && isSafeAnalyticsHttpUrl(resolved.plausible.scriptUrl)) {
    providers.push({ id: 'plausible', label: 'Plausible' })
  }
  if (resolved.ga4.measurementId && isValidGa4MeasurementId(resolved.ga4.measurementId)) {
    providers.push({ id: 'ga4', label: 'GA4' })
  }
  if (resolved.customBeacon.endpointUrl && isSafeAnalyticsHttpUrl(resolved.customBeacon.endpointUrl)) {
    providers.push({ id: 'customBeacon', label: 'Custom Beacon' })
  }

  return providers
}

export function hasAnyAnalyticsProvider(
  analytics?: Partial<DomainAnalytics> | null,
  legacyWebAnalyticsToken?: string,
): boolean {
  return listEnabledAnalyticsProviders(analytics, legacyWebAnalyticsToken).length > 0
}

/**
 * Builds Nuxt `useHead({ script })` entries for script-based analytics providers
 * on prerendered static pages (cards & landing pages). Zero Worker quota.
 */
export function buildAnalyticsHeadScripts(
  analytics: DomainAnalytics,
  fallbackDomain?: string,
): AnalyticsHeadScript[] {
  const resolved = resolveDomainAnalytics(analytics)
  const scripts: AnalyticsHeadScript[] = []

  if (resolved.cloudflare.token) {
    scripts.push({
      key: 'analytics-cloudflare',
      src: 'https://static.cloudflareinsights.com/beacon.min.js',
      defer: true,
      'data-cf-beacon': JSON.stringify({ token: resolved.cloudflare.token }),
    })
  }

  if (resolved.umami.websiteId && isSafeAnalyticsHttpUrl(resolved.umami.scriptUrl)) {
    scripts.push({
      key: 'analytics-umami',
      src: resolved.umami.scriptUrl,
      defer: true,
      'data-website-id': resolved.umami.websiteId,
    })
  }

  if (resolved.plausible.domain && isSafeAnalyticsHttpUrl(resolved.plausible.scriptUrl)) {
    scripts.push({
      key: 'analytics-plausible',
      src: resolved.plausible.scriptUrl,
      defer: true,
      'data-domain': resolved.plausible.domain || fallbackDomain?.trim() || '',
    })
  }

  if (resolved.ga4.measurementId && isValidGa4MeasurementId(resolved.ga4.measurementId)) {
    const measurementId = resolved.ga4.measurementId
    scripts.push({
      key: 'analytics-ga4-src',
      src: `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`,
      async: true,
    })
    scripts.push({
      key: 'analytics-ga4-init',
      textContent: `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config',${safeInlineJson(measurementId)});`,
    })
  }

  return scripts
}

interface BrowserStorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

interface BrowserGlobalLike {
  window?: BrowserGlobalLike
  location?: { href?: string, host?: string, pathname?: string }
  document?: { referrer?: string }
  sessionStorage?: BrowserStorageLike
  navigator?: { sendBeacon?: (url: string, data?: unknown) => boolean }
  fetch?: (input: string, init?: {
    method?: string
    mode?: string
    keepalive?: boolean
    headers?: Record<string, string>
    body?: string
  }) => Promise<unknown>
  crypto?: { randomUUID?: () => string }
}

function generateFallbackUuid(cryptoLike?: { randomUUID?: () => string }): string {
  if (cryptoLike && typeof cryptoLike.randomUUID === 'function') {
    return cryptoLike.randomUUID()
  }
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `anon_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
}

function getAnonymousDistinctId(win: BrowserGlobalLike, g: BrowserGlobalLike): string {
  const storageKey = '__redirector_anon_id'
  const storage = win.sessionStorage ?? g.sessionStorage
  const cryptoLike = win.crypto ?? g.crypto
  try {
    if (storage) {
      const existing = storage.getItem(storageKey)
      if (existing) return existing
      const created = generateFallbackUuid(cryptoLike)
      storage.setItem(storageKey, created)
      return created
    }
  }
  catch {
    // Ignore storage access errors (private browsing / sandboxed iframes)
  }

  return generateFallbackUuid(cryptoLike)
}

function dispatchBeaconJson(
  win: BrowserGlobalLike,
  g: BrowserGlobalLike,
  url: string,
  bodyObj: Record<string, unknown>,
  fetchContentType: string,
): void {
  const body = JSON.stringify(bodyObj)
  const nav = win.navigator ?? g.navigator
  const fetcher = win.fetch ?? g.fetch
  let sent = false

  try {
    if (nav && typeof nav.sendBeacon === 'function') {
      const beaconBody = typeof Blob !== 'undefined' ? new Blob([body], { type: 'text/plain' }) : body
      sent = nav.sendBeacon(url, beaconBody)
    }
  }
  catch {
    sent = false
  }

  if (!sent && typeof fetcher === 'function') {
    try {
      void fetcher(url, {
        method: 'POST',
        mode: 'cors',
        keepalive: true,
        headers: {
          'Content-Type': fetchContentType,
        },
        body,
      }).catch(() => {})
    }
    catch {
      // Never block UI interactions on analytics failure
    }
  }
}

/**
 * Client-only non-blocking beacon helper for PostHog (`/i/v0/e/`, zero-SDK) and
 * Custom Beacon Webhook endpoints on prerendered card pages.
 */
export function sendClientAnalyticsBeacon(
  analytics: DomainAnalytics,
  payload: ClientAnalyticsBeaconPayload,
): void {
  const g = globalThis as unknown as BrowserGlobalLike
  const win = g.window
  if (!win) return

  try {
    const resolved = resolveDomainAnalytics(analytics)
    const hasPostHog = Boolean(resolved.posthog.apiKey && isSafeAnalyticsHttpUrl(resolved.posthog.apiHost))
    const hasCustomBeacon = Boolean(
      resolved.customBeacon.endpointUrl && isSafeAnalyticsHttpUrl(resolved.customBeacon.endpointUrl),
    )

    if (!hasPostHog && !hasCustomBeacon) return

    const loc = win.location ?? g.location
    const doc = win.document ?? g.document
    const currentUrl = loc?.href || `https://${payload.domain}${payload.path}`
    const host = loc?.host || payload.domain
    const pathname = loc?.pathname || payload.path
    const referrer = doc?.referrer || ''

    if (hasPostHog) {
      const distinctId = getAnonymousDistinctId(win, g)
      const properties: Record<string, unknown> = {
        distinct_id: distinctId,
        $process_person_profile: false,
        $current_url: currentUrl,
        $host: host,
        $pathname: pathname,
        $referrer: referrer,
        $lib: 'redirector-beacon',
        redirector_domain: payload.domain,
      }
      if (payload.targetUrl) {
        properties.target_url = payload.targetUrl
      }
      if (payload.linkTitle) {
        properties.link_title = payload.linkTitle
      }

      dispatchBeaconJson(
        win,
        g,
        `${resolved.posthog.apiHost}/i/v0/e/`,
        {
          api_key: resolved.posthog.apiKey,
          event: payload.event === 'card_view' ? '$pageview' : 'card_link_click',
          distinct_id: distinctId,
          properties,
          timestamp: new Date().toISOString(),
        },
        'text/plain',
      )
    }

    if (hasCustomBeacon) {
      dispatchBeaconJson(
        win,
        g,
        resolved.customBeacon.endpointUrl,
        {
          event: payload.event,
          domain: payload.domain,
          path: payload.path,
          ...(payload.targetUrl ? { targetUrl: payload.targetUrl } : {}),
          ...(payload.linkTitle ? { linkTitle: payload.linkTitle } : {}),
          url: currentUrl,
          referrer,
          ts: new Date().toISOString(),
        },
        'application/json',
      )
    }
  }
  catch {
    // Analytics must never break user navigation or card rendering
  }
}
