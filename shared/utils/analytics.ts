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
  event: 'card_view' | 'card_link_click' | 'card_action_click' | 'landing_view' | 'pageleave'
  domain: string
  path: string
  cardSlug?: string
  targetUrl?: string
  linkTitle?: string
  durationSeconds?: number
}

export interface PostHogTestResult {
  ok: boolean
  status?: number
  endpoint: string
  message: string
  blockedLikely?: boolean
}

const OFFICIAL_POSTHOG_HOST_REGEX = /^https:\/\/(?:app|us|us-assets|eu|eu-assets)(?:\.i)?\.posthog\.com$/i
const UUID_V7_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const POSTHOG_SESSION_IDLE_MS = 30 * 60 * 1000
const POSTHOG_SESSION_MAX_MS = 23 * 60 * 60 * 1000
const CAMPAIGN_QUERY_KEYS = [
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_content',
  'utm_term',
  'gclid',
  'fbclid',
  'ttclid',
  'msclkid',
] as const

export function isSafeAnalyticsHttpUrl(url: string): boolean {
  return safeHttpUrlSchema.safeParse(url).success
}

export function isValidGa4MeasurementId(id: string): boolean {
  return GA4_MEASUREMENT_ID_REGEX.test(id)
}

export function isCustomPostHogHost(apiHost: string): boolean {
  const normalized = apiHost.trim().replace(/\/+$/, '')
  return Boolean(normalized) && !OFFICIAL_POSTHOG_HOST_REGEX.test(normalized)
}

export function isValidUuidV7(value: string): boolean {
  return UUID_V7_REGEX.test(value)
}

/**
 * Generates an RFC 9562 UUIDv7 string (48-bit Unix ms timestamp + version 7 + variant 10xx).
 * Required by PostHog for `$session_id` so `$pageview` events populate Web Analytics & Sessions.
 */
export function generateUuidV7(
  timestampMs = Date.now(),
  cryptoLike?: { getRandomValues?: <T extends ArrayBufferView>(arr: T) => T },
): string {
  const ts = Math.max(0, Math.floor(Number.isFinite(timestampMs) ? timestampMs : Date.now()))
  const bytes = new Uint8Array(16)
  let t = ts
  for (let i = 5; i >= 0; i--) {
    bytes[i] = t & 0xff
    t = Math.floor(t / 256)
  }

  const rand = new Uint8Array(10)
  if (cryptoLike?.getRandomValues) {
    cryptoLike.getRandomValues(rand)
  }
  else if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(rand)
  }
  else {
    for (let i = 0; i < rand.length; i++) {
      rand[i] = Math.floor(Math.random() * 256)
    }
  }
  for (let i = 0; i < 10; i++) {
    bytes[6 + i] = rand[i]!
  }

  bytes[6] = (bytes[6]! & 0x0f) | 0x70
  bytes[8] = (bytes[8]! & 0x3f) | 0x80

  const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`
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

/**
 * Generates compact, zero-dependency inline vanilla JS helpers (`__rSend`, `__rPhSend`, `__rTrackLeave`)
 * that emit PostHog Web Analytics-compatible events (valid RFC 9562 UUIDv7 `$session_id` + `$window_id`,
 * persistent `distinct_id`, `$referring_domain`, `$browser`/`$os`/`$device_type`, viewport/screen sizes,
 * UTM/click-ID params, `$lib: "web"`, ISO `timestamp`, event `uuid`, and `$pageleave` on `pagehide`).
 * Shared by static cards, static landing pages, and tracked shortlink redirect pages (0 Worker quota).
 */
export function buildInlinePostHogHelpersJs(options: {
  posthogApiKey?: string
  posthogApiHost?: string
  domain: string
  fallbackPathname?: string
  sourceTag: 'redirector-card-static' | 'redirector-landing-static' | 'redirector-redirect-static'
}): string {
  const apiKey = options.posthogApiKey?.trim() || ''
  const apiHost = (options.posthogApiHost?.trim() || '').replace(/\/+$/, '')
  const hasPostHog = Boolean(apiKey && isSafeAnalyticsHttpUrl(apiHost))
  const customApiHost = hasPostHog && isCustomPostHogHost(apiHost) ? apiHost : ''

  const lines: string[] = [
    'function __rSend(u,p,ct,useBeacon){var b=JSON.stringify(p),ok=false;if(useBeacon){try{if(navigator.sendBeacon){ok=navigator.sendBeacon(u,new Blob([b],{type:"text/plain"}));}}catch(e){}if(ok)return;}if(window.fetch){try{fetch(u,{method:"POST",mode:"cors",credentials:"omit",keepalive:true,headers:{"Content-Type":ct},body:b}).catch(function(){});return;}catch(e){}}try{if(navigator.sendBeacon){navigator.sendBeacon(u,new Blob([b],{type:"text/plain"}));}}catch(e){}}',
  ]

  if (hasPostHog) {
    const endpoint = `${apiHost}/i/v0/e/`
    lines.push(
      'function __rUuid7(ts){var t=Math.max(0,Math.floor(ts||Date.now())),b=new Uint8Array(16),i,r=new Uint8Array(10);for(i=5;i>=0;i--){b[i]=t&255;t=Math.floor(t/256);}if(window.crypto&&crypto.getRandomValues){crypto.getRandomValues(r);}else{for(i=0;i<10;i++)r[i]=Math.floor(Math.random()*256);}for(i=0;i<10;i++)b[6+i]=r[i];b[6]=(b[6]&15)|112;b[8]=(b[8]&63)|128;var h="";for(i=0;i<16;i++)h+=(b[i]<16?"0":"")+b[i].toString(16);return h.slice(0,8)+"-"+h.slice(8,12)+"-"+h.slice(12,16)+"-"+h.slice(16,20)+"-"+h.slice(20,32);}',
      'function __rStoreGet(s,k){try{return s?s.getItem(k):null;}catch(e){return null;}}',
      'function __rStoreSet(s,k,v){try{if(s)s.setItem(k,v);}catch(e){}}',
      'var __rMemDid="",__rMemSid="",__rMemSidStart=0,__rMemSidLast=0,__rMemWid="";',
      'function __rPhIds(now){var ls=null,ss=null;try{ls=window.localStorage;}catch(e){}try{ss=window.sessionStorage;}catch(e){}var did=__rStoreGet(ls,"__redirector_anon_id")||__rStoreGet(ss,"__redirector_anon_id")||__rMemDid;if(!did){did=__rUuid7(now);}__rMemDid=did;__rStoreSet(ls,"__redirector_anon_id",did);__rStoreSet(ss,"__redirector_anon_id",did);var raw=__rStoreGet(ls,"__redirector_ph_sess")||__rStoreGet(ss,"__redirector_ph_sess")||"",sid=__rMemSid,st=__rMemSidStart,lt=__rMemSidLast;if(raw){var ps=raw.split("|");if(ps.length===3){sid=ps[0];st=Number(ps[1])||0;lt=Number(ps[2])||0;}}if(!sid||sid.length!==36||sid.charAt(14)!=="7"||!st||now<st||(now-lt)>1800000||(now-st)>82800000){sid=__rUuid7(now);st=now;}lt=now;__rMemSid=sid;__rMemSidStart=st;__rMemSidLast=lt;var packed=sid+"|"+st+"|"+lt;__rStoreSet(ls,"__redirector_ph_sess",packed);__rStoreSet(ss,"__redirector_ph_sess",packed);var wid=__rStoreGet(ss,"__redirector_ph_wid")||__rMemWid;if(!wid||wid.length!==36||wid.charAt(14)!=="7"){wid=__rUuid7(now);}__rMemWid=wid;__rStoreSet(ss,"__redirector_ph_wid",wid);return{did:did,sid:sid,wid:wid};}',
      'function __rUaMeta(){var ua=(navigator&&navigator.userAgent)||"",dev="Desktop",os="",br="";if(/iPad|Tablet|PlayBook|Silk|(Android(?!.*Mobile))/i.test(ua)){dev="Tablet";}else if(/Mobile|iPhone|iPod|Android.*Mobile|Windows Phone|BlackBerry|Opera Mini|IEMobile/i.test(ua)){dev="Mobile";}if(/iPhone|iPad|iPod/i.test(ua)){os="iOS";}else if(/Android/i.test(ua)){os="Android";}else if(/CrOS/i.test(ua)){os="Chrome OS";}else if(/Windows/i.test(ua)){os="Windows";}else if(/Mac OS X|Macintosh/i.test(ua)){os="Mac OS X";}else if(/Linux/i.test(ua)){os="Linux";}if(/MicroMessenger/i.test(ua)){br="WeChat";}else if(/Edg(?:A|iOS)?\\//i.test(ua)){br="Microsoft Edge";}else if(/OPR\\/|Opera/i.test(ua)){br="Opera";}else if(/SamsungBrowser/i.test(ua)){br="Samsung Internet";}else if(/Firefox|FxiOS/i.test(ua)){br="Firefox";}else if(/Chrome|CriOS/i.test(ua)){br="Chrome";}else if(/Safari/i.test(ua)){br="Safari";}var m={$device_type:dev};if(ua)m.$raw_user_agent=ua;if(os)m.$os=os;if(br)m.$browser=br;return m;}',
      'function __rUtm(){var o={};try{if(location.search&&typeof URLSearchParams==="function"){var sp=new URLSearchParams(location.search),ks=["utm_source","utm_medium","utm_campaign","utm_content","utm_term","gclid","fbclid","ttclid","msclkid"];for(var i=0;i<ks.length;i++){var v=sp.get(ks[i]);if(v)o[ks[i]]=v;}}}catch(e){}return o;}',
      'function __rRefDom(ref){if(!ref)return "$direct";try{return new URL(ref).hostname||"$direct";}catch(e){return "$direct";}}',
      `function __rPhSend(ev,extra,useBeacon){var now=Date.now(),ids=__rPhIds(now),ref=(document&&document.referrer)||"",props=Object.assign({distinct_id:ids.did,$session_id:ids.sid,$window_id:ids.wid,$process_person_profile:false,$current_url:location.href,$host:location.host||${safeInlineJson(options.domain)},$pathname:location.pathname||${safeInlineJson(options.fallbackPathname || '/')},$search:location.search||"",$referrer:ref||"$direct",$referring_domain:__rRefDom(ref),$lib:"web",$lib_version:"redirector-beacon",redirector_source:${safeInlineJson(options.sourceTag)}}${customApiHost ? `,{$lib_custom_api_host:${safeInlineJson(customApiHost)}}` : ''},__rUaMeta(),__rUtm(),extra||{});if(ev==="$pageview"&&document&&document.title){props.title=document.title;}try{if(window.screen&&screen.width){props.$screen_width=screen.width;props.$screen_height=screen.height;}if(window.innerWidth){props.$viewport_width=window.innerWidth;props.$viewport_height=window.innerHeight;}}catch(e){}__rSend(${safeInlineJson(endpoint)},{api_key:${safeInlineJson(apiKey)},event:ev,distinct_id:ids.did,uuid:__rUuid7(now),timestamp:new Date(now).toISOString(),properties:props},"text/plain",Boolean(useBeacon));}`,
    )
  }

  return lines.join('\n')
}

interface BrowserStorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

interface BrowserGlobalLike {
  window?: BrowserGlobalLike
  location?: { href?: string, host?: string, pathname?: string, search?: string }
  document?: { referrer?: string, title?: string }
  screen?: { width?: number, height?: number }
  innerWidth?: number
  innerHeight?: number
  localStorage?: BrowserStorageLike
  sessionStorage?: BrowserStorageLike
  navigator?: {
    userAgent?: string
    sendBeacon?: (url: string, data?: unknown) => boolean
  }
  fetch?: (input: string, init?: {
    method?: string
    mode?: string
    credentials?: string
    keepalive?: boolean
    headers?: Record<string, string>
    body?: string
  }) => Promise<unknown>
  crypto?: {
    randomUUID?: () => string
    getRandomValues?: <T extends ArrayBufferView>(arr: T) => T
  }
}

function safeStorageGet(storage: BrowserStorageLike | undefined, key: string): string | null {
  try {
    return storage ? storage.getItem(key) : null
  }
  catch {
    return null
  }
}

function safeStorageSet(storage: BrowserStorageLike | undefined, key: string, value: string): void {
  try {
    storage?.setItem(key, value)
  }
  catch {
    // Ignore storage access errors (private browsing / sandboxed iframes)
  }
}

let memoryDistinctId = ''
let memorySessionId = ''
let memorySessionStart = 0
let memorySessionLast = 0
let memoryWindowId = ''

function resolvePostHogClientIds(
  win: BrowserGlobalLike,
  g: BrowserGlobalLike,
  nowMs: number,
): { distinctId: string, sessionId: string, windowId: string } {
  const ls = win.localStorage ?? g.localStorage
  const ss = win.sessionStorage ?? g.sessionStorage
  const cryptoLike = win.crypto ?? g.crypto

  let distinctId = safeStorageGet(ls, '__redirector_anon_id')
    || safeStorageGet(ss, '__redirector_anon_id')
    || memoryDistinctId
  if (!distinctId) {
    distinctId = generateUuidV7(nowMs, cryptoLike)
  }
  memoryDistinctId = distinctId
  safeStorageSet(ls, '__redirector_anon_id', distinctId)
  safeStorageSet(ss, '__redirector_anon_id', distinctId)

  const rawSession = safeStorageGet(ls, '__redirector_ph_sess')
    || safeStorageGet(ss, '__redirector_ph_sess')
    || ''
  let sessionId = memorySessionId
  let sessionStart = memorySessionStart
  let sessionLast = memorySessionLast
  if (rawSession) {
    const parts = rawSession.split('|')
    if (parts.length === 3) {
      sessionId = parts[0] || ''
      sessionStart = Number(parts[1]) || 0
      sessionLast = Number(parts[2]) || 0
    }
  }

  if (
    !sessionId
    || !isValidUuidV7(sessionId)
    || !sessionStart
    || nowMs < sessionStart
    || (nowMs - sessionLast) > POSTHOG_SESSION_IDLE_MS
    || (nowMs - sessionStart) > POSTHOG_SESSION_MAX_MS
  ) {
    sessionId = generateUuidV7(nowMs, cryptoLike)
    sessionStart = nowMs
  }
  sessionLast = nowMs
  memorySessionId = sessionId
  memorySessionStart = sessionStart
  memorySessionLast = sessionLast
  const packedSession = `${sessionId}|${sessionStart}|${sessionLast}`
  safeStorageSet(ls, '__redirector_ph_sess', packedSession)
  safeStorageSet(ss, '__redirector_ph_sess', packedSession)

  let windowId = safeStorageGet(ss, '__redirector_ph_wid') || memoryWindowId
  if (!windowId || !isValidUuidV7(windowId)) {
    windowId = generateUuidV7(nowMs, cryptoLike)
  }
  memoryWindowId = windowId
  safeStorageSet(ss, '__redirector_ph_wid', windowId)

  return { distinctId, sessionId, windowId }
}

function parseUserAgentMeta(ua: string): Record<string, string> {
  let deviceType = 'Desktop'
  if (/iPad|Tablet|PlayBook|Silk|(Android(?!.*Mobile))/i.test(ua)) {
    deviceType = 'Tablet'
  }
  else if (/Mobile|iPhone|iPod|Android.*Mobile|Windows Phone|BlackBerry|Opera Mini|IEMobile/i.test(ua)) {
    deviceType = 'Mobile'
  }

  let os = ''
  if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS'
  else if (/Android/i.test(ua)) os = 'Android'
  else if (/CrOS/i.test(ua)) os = 'Chrome OS'
  else if (/Windows/i.test(ua)) os = 'Windows'
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'Mac OS X'
  else if (/Linux/i.test(ua)) os = 'Linux'

  let browser = ''
  if (/MicroMessenger/i.test(ua)) browser = 'WeChat'
  else if (/Edg(?:A|iOS)?\//i.test(ua)) browser = 'Microsoft Edge'
  else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera'
  else if (/SamsungBrowser/i.test(ua)) browser = 'Samsung Internet'
  else if (/Firefox|FxiOS/i.test(ua)) browser = 'Firefox'
  else if (/Chrome|CriOS/i.test(ua)) browser = 'Chrome'
  else if (/Safari/i.test(ua)) browser = 'Safari'

  const meta: Record<string, string> = { $device_type: deviceType }
  if (ua) meta.$raw_user_agent = ua
  if (os) meta.$os = os
  if (browser) meta.$browser = browser
  return meta
}

function parseReferringDomain(referrer: string): string {
  if (!referrer) return '$direct'
  try {
    return new URL(referrer).hostname || '$direct'
  }
  catch {
    return '$direct'
  }
}

function extractCampaignParams(search?: string): Record<string, string> {
  const out: Record<string, string> = {}
  if (!search) return out
  try {
    const params = new URLSearchParams(search)
    for (const key of CAMPAIGN_QUERY_KEYS) {
      const value = params.get(key)
      if (value) out[key] = value
    }
  }
  catch {
    // Ignore malformed search strings
  }
  return out
}

function dispatchBeaconJson(
  win: BrowserGlobalLike,
  g: BrowserGlobalLike,
  url: string,
  bodyObj: Record<string, unknown>,
  fetchContentType: string,
  preferSendBeacon = false,
): void {
  const body = JSON.stringify(bodyObj)
  const nav = win.navigator ?? g.navigator
  const fetcher = win.fetch ?? g.fetch

  const trySendBeacon = (): boolean => {
    try {
      if (nav && typeof nav.sendBeacon === 'function') {
        const beaconBody = typeof Blob !== 'undefined' ? new Blob([body], { type: 'text/plain' }) : body
        return nav.sendBeacon(url, beaconBody)
      }
    }
    catch {
      return false
    }
    return false
  }

  const tryFetch = (): boolean => {
    if (typeof fetcher !== 'function') return false
    try {
      void fetcher(url, {
        method: 'POST',
        mode: 'cors',
        credentials: 'omit',
        keepalive: true,
        headers: {
          'Content-Type': fetchContentType,
        },
        body,
      }).catch(() => {})
      return true
    }
    catch {
      return false
    }
  }

  if (preferSendBeacon) {
    if (!trySendBeacon()) {
      tryFetch()
    }
    return
  }

  if (!tryFetch()) {
    trySendBeacon()
  }
}

/**
 * Client-only non-blocking beacon helper for PostHog (`/i/v0/e/`, zero-SDK with full
 * Web Analytics UUIDv7 session/window tracking) and Custom Beacon Webhook endpoints
 * on prerendered Nuxt pages.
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
    const nav = win.navigator ?? g.navigator
    const scr = win.screen ?? g.screen
    const cryptoLike = win.crypto ?? g.crypto
    const currentUrl = loc?.href || `https://${payload.domain}${payload.path}`
    const host = loc?.host || payload.domain
    const pathname = loc?.pathname || payload.path
    const search = loc?.search || ''
    const referrer = doc?.referrer || ''
    const nowMs = Date.now()
    const isoTs = new Date(nowMs).toISOString()

    if (hasPostHog) {
      const { distinctId, sessionId, windowId } = resolvePostHogClientIds(win, g, nowMs)
      const phEvent = (payload.event === 'card_view' || payload.event === 'landing_view')
        ? '$pageview'
        : payload.event === 'pageleave'
          ? '$pageleave'
          : payload.event

      const properties: Record<string, unknown> = {
        distinct_id: distinctId,
        $session_id: sessionId,
        $window_id: windowId,
        $process_person_profile: false,
        $current_url: currentUrl,
        $host: host,
        $pathname: pathname,
        $search: search,
        $referrer: referrer || '$direct',
        $referring_domain: parseReferringDomain(referrer),
        $lib: 'web',
        $lib_version: 'redirector-beacon',
        redirector_source: 'redirector-nuxt-ssg',
        redirector_domain: payload.domain,
        ...parseUserAgentMeta(nav?.userAgent || ''),
        ...extractCampaignParams(search),
      }

      if (isCustomPostHogHost(resolved.posthog.apiHost)) {
        properties.$lib_custom_api_host = resolved.posthog.apiHost
      }
      if (phEvent === '$pageview' && doc?.title) {
        properties.title = doc.title
      }
      if (scr?.width && scr?.height) {
        properties.$screen_width = scr.width
        properties.$screen_height = scr.height
      }
      if (win.innerWidth && win.innerHeight) {
        properties.$viewport_width = win.innerWidth
        properties.$viewport_height = win.innerHeight
      }
      if (payload.cardSlug) {
        properties.card_slug = payload.cardSlug
      }
      if (payload.targetUrl) {
        properties.target_url = payload.targetUrl
      }
      if (payload.linkTitle) {
        properties.link_title = payload.linkTitle
      }
      if (payload.event === 'pageleave' && typeof payload.durationSeconds === 'number') {
        properties.$prev_pageview_duration = Math.max(0, Math.round(payload.durationSeconds * 10) / 10)
      }

      dispatchBeaconJson(
        win,
        g,
        `${resolved.posthog.apiHost}/i/v0/e/`,
        {
          api_key: resolved.posthog.apiKey,
          event: phEvent,
          distinct_id: distinctId,
          uuid: generateUuidV7(nowMs, cryptoLike),
          timestamp: isoTs,
          properties,
        },
        'text/plain',
        payload.event === 'pageleave',
      )
    }

    if (hasCustomBeacon && payload.event !== 'pageleave') {
      dispatchBeaconJson(
        win,
        g,
        resolved.customBeacon.endpointUrl,
        {
          event: payload.event,
          domain: payload.domain,
          path: payload.path,
          ...(payload.cardSlug ? { cardSlug: payload.cardSlug } : {}),
          ...(payload.targetUrl ? { targetUrl: payload.targetUrl } : {}),
          ...(payload.linkTitle ? { linkTitle: payload.linkTitle } : {}),
          url: currentUrl,
          referrer,
          ts: isoTs,
        },
        'application/json',
        true,
      )
    }
  }
  catch {
    // Analytics must never break user navigation or card rendering
  }
}

/**
 * Browser-side connectivity check for Admin UI ("测试 PostHog 连通性").
 * Sends a single `redirector_connection_test` event directly from the user's browser
 * to surface ad-blocker blocks, CORS errors, or HTTP status errors immediately.
 */
export async function sendPostHogTestEvent(
  apiKey: string,
  apiHost: string,
  domain?: string,
): Promise<PostHogTestResult> {
  const cleanKey = apiKey.trim()
  const cleanHost = (apiHost.trim() || DEFAULT_POSTHOG_API_HOST).replace(/\/+$/, '')
  const endpoint = `${cleanHost}/i/v0/e/`

  if (!cleanKey) {
    return { ok: false, endpoint, message: '请先填写 Project API Key (phc_...)' }
  }
  if (!isSafeAnalyticsHttpUrl(cleanHost)) {
    return { ok: false, endpoint, message: 'API Host 格式无效，请填写以 https:// 开头的地址' }
  }

  const g = globalThis as unknown as BrowserGlobalLike
  const win = g.window
  const loc = win?.location ?? g.location
  const nav = win?.navigator ?? g.navigator

  const nowMs = Date.now()
  const sid = generateUuidV7(nowMs)
  const wid = generateUuidV7(nowMs)
  const did = generateUuidV7(nowMs)
  const payload = {
    api_key: cleanKey,
    event: 'redirector_connection_test',
    distinct_id: did,
    uuid: generateUuidV7(nowMs),
    timestamp: new Date(nowMs).toISOString(),
    properties: {
      distinct_id: did,
      $session_id: sid,
      $window_id: wid,
      $process_person_profile: false,
      $current_url: loc?.href || `https://${domain || 'admin.local'}/`,
      $host: domain || loc?.host || 'admin.local',
      $pathname: '/_redirector_test',
      $referrer: '$direct',
      $referring_domain: '$direct',
      $lib: 'web',
      $lib_version: 'redirector-beacon',
      redirector_source: 'admin-connection-test',
      ...(isCustomPostHogHost(cleanHost) ? { $lib_custom_api_host: cleanHost } : {}),
      ...(nav?.userAgent ? parseUserAgentMeta(nav.userAgent) : {}),
    },
  }

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      mode: 'cors',
      credentials: 'omit',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify(payload),
    })

    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        endpoint,
        message: `PostHog 返回 HTTP ${res.status}，请检查 API Host 与 Project API Key 是否正确。`,
      }
    }

    return {
      ok: true,
      status: res.status,
      endpoint,
      message: `已送达 ${endpoint}（HTTP ${res.status}）。请等待 10–30 秒在 PostHog 的 Activity → Events 搜索 "redirector_connection_test" 确认入库（如未出现请核对 US/EU 区域与 Key 是否属于同一项目），并在保存后点击「一键部署」。`,
    }
  }
  catch {
    return {
      ok: false,
      blockedLikely: true,
      endpoint,
      message: `浏览器无法请求 ${endpoint}（常见原因：广告拦截插件/Brave Shields 屏蔽了 posthog.com，或自建反代 CORS 配置异常）。可关闭广告拦截再试，或为 API Host 配置自建反向代理。`,
    }
  }
}
