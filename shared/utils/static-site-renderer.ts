import { extractMediaHeroCoverUrl } from '../json-render/card-catalog'
import { resolveCardI18n, sanitizeCardCustomCss, type CardConfig, type CardI18nConfig, type SocialPlatform } from '../schemas/card'
import { validateRedirectTarget } from '../schemas/common'
import type { DomainAnalytics, DomainConfigRecord, PublicDomainConfig } from '../schemas/domain'
import type { RedirectRule } from '../schemas/route'
import type { SystemSettingsRecord } from '../schemas/settings'
import {
  buildInlinePostHogHelpersJs,
  hasAnyAnalyticsProvider,
  isSafeAnalyticsHttpUrl,
  isValidGa4MeasurementId,
  mergeDomainAnalytics,
  resolveDomainAnalytics,
} from './analytics'
import { findBrandIconMeta, getBrandIconColor } from './brand-icons'
import { getBrandLogoEntry, renderBrandLogoSvg } from './brand-logos'
import {
  PUBLIC_LOCALES,
  PUBLIC_LOCALE_META,
  PUBLIC_UI_STRINGS,
  detectKnownPublicPhraseKey,
  extractSpecI18n,
  type SpecI18nMap,
} from './i18n'
import {
  CARD_AVATAR_RADIUS_PX,
  CARD_BANNER_HEIGHT_PX,
  CARD_FONT_STACK,
  CARD_MAX_WIDTH_PX,
  CARD_RADIUS_PX,
  CARD_SHADOW_CSS,
  CARD_THEME_PALETTES,
  SOCIAL_PLATFORM_META,
  buildCardPatternCss,
  formatCssUrlValue,
  sanitizeCardGradient,
  sanitizeCardHexColor,
  sanitizeCardImageUrl,
} from './card-themes'
import {
  generateHeadersFile,
  generateRedirectsFile,
  generateTrackingRedirectHtml,
  type RedirectConflictError,
} from './cloudflare-artifacts'

export interface StaticSiteBundleFile {
  path: string
  content: string
  contentType: string
}

export interface DirectUploadSiteBundle {
  files: StaticSiteBundleFile[]
  redirectsContent: string
  headersContent: string
  staticRedirects: number
  dynamicRedirects: number
  trackedPagesCount: number
  enabledCardsCount: number
  warnings: string[]
  errors: RedirectConflictError[]
}

const RADIUS_MAP: Record<CardConfig['theme']['buttonStyle'], string> = {
  rounded: '12px',
  pill: '9999px',
  sharp: '6px',
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

function safeInlineJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
}

function sanitizeHref(raw: unknown): string {
  if (typeof raw !== 'string') return '#'
  const trimmed = raw.trim()
  if (!trimmed) return '#'
  if (trimmed.startsWith('mailto:')) {
    return trimmed.length > 7 && !/\s/.test(trimmed) ? trimmed : '#'
  }
  return validateRedirectTarget(trimmed) === null ? trimmed : '#'
}

function getInitials(title: string): string {
  const clean = title.trim()
  if (!clean) return 'R'
  const parts = clean.split(/\s+/).filter(Boolean)
  if (parts.length >= 2) {
    return `${parts[0]![0] || ''}${parts[1]![0] || ''}`.toUpperCase()
  }
  return clean.slice(0, 2).toUpperCase()
}

function isExternalHref(href: string): boolean {
  return href.startsWith('http://') || href.startsWith('https://')
}

function renderInlineIconSvg(iconName?: string | null, size = 18): string {
  const brand = findBrandIconMeta(iconName)
  if (brand) {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">${brand.svgBody}</svg>`
  }

  const key = (iconName || '').trim().toLowerCase()
  const baseAttr = `width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"`

  if (key.includes('github')) {
    return `<svg ${baseAttr}><path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.4 5.4 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4"/><path d="M9 18c-4.51 2-5-2-7-2"/></svg>`
  }
  if (key.endsWith('-x') || key === 'x') {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>`
  }
  if (key.includes('disc') || key.includes('music')) {
    return `<svg ${baseAttr}><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="2"/><path d="M6 12c0-1.7.7-3.2 1.8-4.2"/><path d="M18 12c0 1.7-.7 3.2-1.8 4.2"/></svg>`
  }
  if (key.includes('headphones')) {
    return `<svg ${baseAttr}><path d="M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3"/></svg>`
  }
  if (key.includes('play')) {
    return `<svg ${baseAttr}><circle cx="12" cy="12" r="10"/><polygon points="10 8 16 12 10 16 10 8" fill="currentColor" stroke="none"/></svg>`
  }
  if (key.includes('mail')) {
    return `<svg ${baseAttr}><rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>`
  }
  if (key.includes('globe') || key.includes('website')) {
    return `<svg ${baseAttr}><circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/></svg>`
  }
  if (key.includes('book')) {
    return `<svg ${baseAttr}><path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/></svg>`
  }
  if (key.includes('sparkle') || key.includes('star')) {
    return `<svg ${baseAttr}><path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/></svg>`
  }
  if (key.includes('zap')) {
    return `<svg ${baseAttr}><path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/></svg>`
  }
  if (key.includes('copy')) {
    return `<svg ${baseAttr}><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>`
  }
  if (key.includes('download')) {
    return `<svg ${baseAttr}><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/></svg>`
  }
  if (key.includes('send') || key.includes('telegram')) {
    return `<svg ${baseAttr}><path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z"/><path d="m21.854 2.147-10.94 10.939"/></svg>`
  }
  if (key.includes('message') || key.includes('discord') || key.includes('wechat')) {
    return `<svg ${baseAttr}><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/></svg>`
  }
  if (key.includes('code')) {
    return `<svg ${baseAttr}><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>`
  }
  if (key.includes('shopping')) {
    return `<svg ${baseAttr}><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>`
  }
  if (key.includes('calendar')) {
    return `<svg ${baseAttr}><path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/></svg>`
  }
  if (key.includes('link')) {
    return `<svg ${baseAttr}><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>`
  }
  return `<svg ${baseAttr}><path d="M7 7h10v10"/><path d="M7 17 17 7"/></svg>`
}

function buildAnalyticsHeadHtml(analytics: DomainAnalytics, domain: string): string {
  const tags: string[] = []
  if (analytics.cloudflare.token) {
    tags.push(
      `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon="${escapeHtml(JSON.stringify({ token: analytics.cloudflare.token }))}"></script>`,
    )
  }
  if (analytics.umami.websiteId && isSafeAnalyticsHttpUrl(analytics.umami.scriptUrl)) {
    tags.push(
      `<script defer src="${escapeHtml(analytics.umami.scriptUrl)}" data-website-id="${escapeHtml(analytics.umami.websiteId)}"></script>`,
    )
  }
  if (analytics.plausible.domain && isSafeAnalyticsHttpUrl(analytics.plausible.scriptUrl)) {
    tags.push(
      `<script defer src="${escapeHtml(analytics.plausible.scriptUrl)}" data-domain="${escapeHtml(analytics.plausible.domain || domain)}"></script>`,
    )
  }
  if (analytics.ga4.measurementId && isValidGa4MeasurementId(analytics.ga4.measurementId)) {
    const id = analytics.ga4.measurementId
    tags.push(
      `<script async src="https://www.googletagmanager.com/gtag/js?id=${escapeHtml(encodeURIComponent(id))}"></script>`,
      `<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config',${safeInlineJson(id)},{transport_type:'beacon'});</script>`,
    )
  }
  return tags.join('\n')
}

function buildCardRuntimeScript(params: {
  domain: string
  slug: string
  analytics: DomainAnalytics
  enableAnalytics: boolean
  hasAudioPreview?: boolean
  i18n?: CardI18nConfig
  specI18n?: SpecI18nMap
}): string {
  const hasPostHog = params.enableAnalytics
    && Boolean(params.analytics.posthog.apiKey && isSafeAnalyticsHttpUrl(params.analytics.posthog.apiHost))
  const hasCustomBeacon = params.enableAnalytics
    && Boolean(params.analytics.customBeacon.endpointUrl && isSafeAnalyticsHttpUrl(params.analytics.customBeacon.endpointUrl))
  const hasGa4 = params.enableAnalytics && Boolean(params.analytics.ga4.measurementId)

  const i18n = resolveCardI18n(params.i18n)
  const lines: string[] = [
    '(function(){',
    `var DOMAIN=${safeInlineJson(params.domain)};`,
    `var SLUG=${safeInlineJson(params.slug)};`,
    `var I18N_UI=${safeInlineJson(PUBLIC_UI_STRINGS)};`,
    `var I18N_CFG=${safeInlineJson({
      autoDetect: i18n.autoDetect !== false,
      defaultLocale: i18n.defaultLocale,
      translations: i18n.translations ?? {},
    })};`,
    `var I18N_SPEC=${safeInlineJson(params.specI18n ?? {})};`,
    'var curLocale=I18N_CFG.defaultLocale||"zh-CN";',
    'function normLoc(tags,fb){var arr=Array.isArray(tags)?tags:(tags?[tags]:[]);for(var i=0;i<arr.length;i++){var t=String(arr[i]||"").trim().toLowerCase().replace(/_/g,"-");if(!t)continue;if(t==="zh-tw"||t==="zh-hk"||t==="zh-mo"||t.indexOf("zh-hant")===0)return "zh-TW";if(t==="zh"||t==="zh-cn"||t==="zh-sg"||t.indexOf("zh-hans")===0||t.indexOf("zh-")===0)return "zh-CN";if(t==="ja"||t.indexOf("ja-")===0)return "ja";if(t==="ko"||t.indexOf("ko-")===0)return "ko";if(t==="en"||t.indexOf("en-")===0)return "en";}return fb||"zh-CN";}',
    'function getUi(k){return (I18N_UI[curLocale]&&I18N_UI[curLocale][k])||(I18N_UI["zh-CN"]&&I18N_UI["zh-CN"][k])||"";}',
    'function applyLocale(loc,persist){',
    '  if(!I18N_UI[loc])loc=I18N_CFG.defaultLocale||"zh-CN";',
    '  curLocale=loc;',
    '  document.documentElement.lang=loc;',
    '  if(persist){try{localStorage.setItem("__redirector_card_locale",loc);}catch(e){}}',
    '  var sel=document.getElementById("r-lang-select");if(sel&&sel.value!==loc)sel.value=loc;',
    '  var ov=(I18N_CFG.translations&&I18N_CFG.translations[loc])||{};',
    '  var specOv=(I18N_SPEC&&I18N_SPEC[loc])||{};',
    '  document.querySelectorAll("[data-i18n-phrase],[data-i18n-field],[data-i18n-link],[data-i18n-el]").forEach(function(el){',
    '    if(el.getAttribute("data-i18n-orig")===null)el.setAttribute("data-i18n-orig",el.textContent||"");',
    '    var next=null;',
    '    var fk=el.getAttribute("data-i18n-field");',
    '    if(fk&&ov&&typeof ov[fk]==="string"&&ov[fk].trim())next=ov[fk].trim();',
    '    if(next===null){var ls=el.getAttribute("data-i18n-link")||"";var li=ls.lastIndexOf(":");if(li>0){var lid=ls.slice(0,li),lp=ls.slice(li+1);var lov=ov&&ov.links&&ov.links[lid];if(lov&&typeof lov[lp]==="string"&&lov[lp].trim())next=lov[lp].trim();}}',
    '    if(next===null){var es=el.getAttribute("data-i18n-el")||"";var ei=es.lastIndexOf(":");if(ei>0){var eid=es.slice(0,ei),ep=es.slice(ei+1);var eov=specOv&&specOv[eid];if(eov&&typeof eov[ep]==="string"&&eov[ep].trim())next=eov[ep].trim();}}',
    '    if(next===null){var pk=el.getAttribute("data-i18n-phrase");if(pk)next=getUi(pk)||null;}',
    '    el.textContent=next!==null?next:(el.getAttribute("data-i18n-orig")||"");',
    '  });',
    '}',
    '(function initLang(){var saved=null;try{saved=localStorage.getItem("__redirector_card_locale");}catch(e){}var next=(saved&&I18N_UI[saved])?saved:(I18N_CFG.autoDetect?normLoc((navigator.languages&&navigator.languages.length)?navigator.languages:navigator.language,I18N_CFG.defaultLocale):I18N_CFG.defaultLocale);applyLocale(next,false);var sel=document.getElementById("r-lang-select");if(sel){sel.addEventListener("change",function(){applyLocale(sel.value,true);});}})();',
  ]

  if (hasPostHog || hasCustomBeacon || hasGa4) {
    if (hasPostHog || hasCustomBeacon) {
      lines.push(
        buildInlinePostHogHelpersJs({
          posthogApiKey: hasPostHog ? params.analytics.posthog.apiKey : '',
          posthogApiHost: hasPostHog ? params.analytics.posthog.apiHost : '',
          domain: params.domain,
          fallbackPathname: `/${params.slug}`,
          sourceTag: 'redirector-card-static',
        }),
      )
    }
    lines.push(
      'var __rPageStart=Date.now(),__rLeftSent=false;',
      'function track(ev,props){',
      hasPostHog
        ? 'if(typeof __rPhSend==="function"){__rPhSend(ev==="card_view"?"$pageview":ev,Object.assign({card_slug:SLUG},props||{}),false);}'
        : '',
      hasCustomBeacon
        ? `__rSend(${safeInlineJson(params.analytics.customBeacon.endpointUrl)},Object.assign({event:ev,domain:DOMAIN,cardSlug:SLUG,url:location.href,referrer:document.referrer||"",ts:new Date().toISOString()},props||{}),"application/json",true);`
        : '',
      hasGa4
        ? 'if(typeof window.gtag==="function"){try{window.gtag("event",ev,Object.assign({card_slug:SLUG,transport_type:"beacon"},props||{}));}catch(e){}}'
        : '',
      '}',
      'track("card_view",{});',
      hasPostHog
        ? 'function __rSendLeave(){if(__rLeftSent)return;__rLeftSent=true;var dur=Math.max(0,Math.round((Date.now()-__rPageStart)/100)/10);__rPhSend("$pageleave",{card_slug:SLUG,$prev_pageview_duration:dur},true);}window.addEventListener("pagehide",__rSendLeave);document.addEventListener("visibilitychange",function(){if(document.visibilityState==="hidden")__rSendLeave();});'
        : '',
    )
  }
  else {
    lines.push('function track(){}')
  }

  if (params.hasAudioPreview) {
    lines.push(
      'function fmtTime(sec){var s=Math.max(0,Math.floor(isFinite(sec)?sec:0));return Math.floor(s/60)+":"+(s%60<10?"0":"")+(s%60);}',
      'function bindAudio(audio,aBtn,aBar,aTime){',
      '  if(!audio||!aBtn)return;',
      '  aBtn.addEventListener("click",function(){if(audio.paused){audio.play().catch(function(){});}else{audio.pause();}});',
      '  audio.addEventListener("play",function(){aBtn.classList.add("is-playing");aBtn.setAttribute("aria-label",getUi("pausePreview")||"Pause preview");});',
      '  audio.addEventListener("pause",function(){aBtn.classList.remove("is-playing");aBtn.setAttribute("aria-label",getUi("playPreview")||"Play preview");});',
      '  audio.addEventListener("timeupdate",function(){if(aTime)aTime.textContent=fmtTime(audio.currentTime);if(aBar&&audio.duration)aBar.style.width=Math.min(100,(audio.currentTime/audio.duration)*100)+"%";});',
      '  audio.addEventListener("ended",function(){aBtn.classList.remove("is-playing");if(aBar)aBar.style.width="0%";if(aTime)aTime.textContent="0:00";});',
      '}',
      'bindAudio(document.getElementById("r-audio"),document.getElementById("r-audio-btn"),document.getElementById("r-audio-bar"),document.getElementById("r-audio-time"));',
      'document.querySelectorAll("[data-r-audio-box]").forEach(function(box){bindAudio(box.querySelector("audio"),box.querySelector("[data-r-audio-btn]"),box.querySelector("[data-r-audio-bar]"),box.querySelector("[data-r-audio-time]"));});',
    )
  }

  lines.push(
    'var toastEl=document.getElementById("r-toast");var toastTimer=0;',
    'function showToast(msg){if(!toastEl)return;toastEl.textContent=msg;toastEl.classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(function(){toastEl.classList.remove("show");},2200);}',
    'document.addEventListener("click",function(e){',
    '  var a=e.target&&e.target.closest?e.target.closest("a[data-track-link]"):null;',
    '  if(a){track("card_link_click",{target:a.getAttribute("href")||"",title:a.getAttribute("data-track-title")||""});return;}',
    '  var btn=e.target&&e.target.closest?e.target.closest("button[data-action]"):null;',
    '  if(!btn)return;',
    '  var act=btn.getAttribute("data-action");',
    '  if(act==="copy_text"){',
    '    var txt=btn.getAttribute("data-copy-text")||"";',
    '    var msg=btn.getAttribute("data-copy-msg")||getUi("copied")||"Copied";',
    '    if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(txt).then(function(){showToast(msg);}).catch(function(){showToast(txt);});}else{showToast(txt);}',
    '    track("card_action_click",{action:"copy_text",label:btn.textContent||""});',
    '  }else if(act==="open_url"){',
    '    var url=btn.getAttribute("data-open-url")||"";',
    '    if(url){track("card_link_click",{target:url,title:btn.getAttribute("data-open-title")||""});if(url.indexOf("http")===0){window.open(url,"_blank","noopener,noreferrer");}else{window.location.href=url;}}',
    '  }',
    '});',
    '})();',
  )

  return `<script>${lines.filter(Boolean).join('\n')}</script>`
}

interface JsonSpecElement {
  type?: string
  props?: Record<string, unknown>
  children?: string[]
  on?: Record<string, { action?: string, params?: Record<string, unknown> } | Array<{ action?: string, params?: Record<string, unknown> }>>
}

function renderJsonRenderTree(
  spec: { root: string, elements: Record<string, JsonSpecElement> },
  ctx: {
    radius: string
    isDark: boolean
    slCtaRadius: string
    accentColor?: string
  },
): { html: string, hasAudio: boolean } {
  const { radius, isDark, slCtaRadius, accentColor } = ctx
  const visited = new Set<string>()
  let hasAudio = false

  const renderNode = (id: string, depth: number): string => {
    if (depth > 16 || visited.has(id)) return ''
    const el = spec.elements?.[id]
    if (!el || typeof el.type !== 'string') return ''
    visited.add(id)

    const props = (el.props && typeof el.props === 'object') ? el.props : {}
    const childrenHtml = Array.isArray(el.children)
      ? el.children.map(childId => renderNode(childId, depth + 1)).join('')
      : ''

    visited.delete(id)

    const str = (key: string) => (typeof props[key] === 'string' ? (props[key] as string).trim() : '')
    const i18nAttrs = (
      elId: string,
      prop: string,
      rawText: string,
      opts?: { autoPhrase?: boolean, field?: string },
    ) => {
      const attrs: string[] = [`data-i18n-el="${escapeHtml(`${elId}:${prop}`)}"`]
      if (opts?.field) {
        attrs.push(`data-i18n-field="${escapeHtml(opts.field)}"`)
      }
      if (opts?.autoPhrase) {
        const pk = detectKnownPublicPhraseKey(rawText)
        if (pk) attrs.push(`data-i18n-phrase="${pk}"`)
      }
      return ` ${attrs.join(' ')}`
    }

    switch (el.type) {
      case 'Stack': {
        const dir = props.direction === 'horizontal' ? 'row' : 'column'
        const gapMap: Record<string, string> = { xs: '6px', sm: '10px', md: '14px', lg: '20px' }
        const alignMap: Record<string, string> = { start: 'flex-start', center: 'center', end: 'flex-end', stretch: 'stretch' }
        const gap = gapMap[String(props.gap || 'md')] || '14px'
        const align = alignMap[String(props.align || 'stretch')] || 'stretch'
        const wrap = dir === 'row' ? 'flex-wrap:wrap;' : ''
        return `<div class="jr-stack" style="display:flex;flex-direction:${dir};gap:${gap};align-items:${align};${wrap}">${childrenHtml}</div>`
      }

      case 'Grid': {
        const cols = props.columns === 1 ? 1 : props.columns === 3 ? 3 : 2
        const gapMap: Record<string, string> = { xs: '8px', sm: '10px', md: '14px' }
        const gap = gapMap[String(props.gap || 'sm')] || '10px'
        return `<div class="jr-grid jr-grid-${cols}" style="gap:${gap}">${childrenHtml}</div>`
      }

      case 'Section': {
        const title = str('title')
        const subtitle = str('subtitle')
        const variant = props.variant === 'accent' ? 'accent' : props.variant === 'outline' ? 'outline' : 'subtle'
        const padMap: Record<string, string> = { sm: '12px', md: '16px', lg: '20px' }
        const pad = padMap[String(props.padding || 'md')] || '16px'
        const header = (title || subtitle)
          ? `<div class="jr-sec-hd">${title ? `<div class="jr-sec-title"${i18nAttrs(id, 'title', title)}>${escapeHtml(title)}</div>` : ''}${subtitle ? `<div class="jr-sec-sub"${i18nAttrs(id, 'subtitle', subtitle)}>${escapeHtml(subtitle)}</div>` : ''}</div>`
          : ''
        return `<section class="jr-section jr-sec-${variant}" style="padding:${pad};border-radius:${radius}">${header}${childrenHtml}</section>`
      }

      case 'ProfileHeader': {
        const title = str('title') || 'Profile'
        const subtitle = str('subtitle')
        const bio = str('bio')
        const badge = str('badge')
        const avatarSrc = sanitizeCardImageUrl(props.avatarUrl)
        const left = props.align === 'left'
        const avatarHtml = avatarSrc
          ? `<img class="avatar redirector-avatar" src="${escapeHtml(avatarSrc)}" alt="${escapeHtml(title)}" loading="eager">`
          : `<div class="avatar avatar-fallback redirector-avatar">${escapeHtml(getInitials(title))}</div>`
        return `<header class="profile${left ? ' profile-left' : ''}">
          ${avatarHtml}
          <div class="profile-meta">
            <div class="title-row"><h1 class="redirector-title"${i18nAttrs(id, 'title', title, { field: 'title' })}>${escapeHtml(title)}</h1>${badge ? `<span class="badge"${i18nAttrs(id, 'badge', badge, { autoPhrase: true, field: 'badge' })}>${escapeHtml(badge)}</span>` : ''}</div>
            ${subtitle ? `<p class="subtitle redirector-subtitle"${i18nAttrs(id, 'subtitle', subtitle, { autoPhrase: true, field: 'subtitle' })}>${escapeHtml(subtitle)}</p>` : ''}
            ${bio ? `<p class="bio redirector-bio"${i18nAttrs(id, 'bio', bio, { field: 'bio' })}>${escapeHtml(bio)}</p>` : ''}
          </div>
        </header>`
      }

      case 'SocialBar': {
        const items = Array.isArray(props.items) ? props.items : []
        const left = props.align === 'left'
        const rendered = items.map((raw) => {
          const item = raw as { platform?: SocialPlatform, url?: string, label?: string }
          const href = sanitizeHref(item.url)
          const meta = item.platform ? SOCIAL_PLATFORM_META[item.platform] : undefined
          const label = item.label?.trim() || meta?.label || 'Link'
          const ext = isExternalHref(href) ? ' target="_blank" rel="noopener noreferrer"' : ''
          return `<a class="social-btn redirector-social" href="${escapeHtml(href)}" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}" data-track-link="1" data-track-title="${escapeHtml(label)}"${ext}>${renderInlineIconSvg(meta?.icon || item.platform, 18)}</a>`
        }).join('')
        return `<nav class="socials${left ? ' socials-left' : ''}" aria-label="Social links">${rendered}</nav>`
      }

      case 'LinkButton': {
        const title = str('title') || 'Link'
        const subtitle = str('subtitle')
        const badge = str('badge')
        const href = sanitizeHref(props.url)
        const highlight = Boolean(props.highlight)
        const ext = isExternalHref(href) ? ' target="_blank" rel="noopener noreferrer"' : ''
        return `<a class="link-btn redirector-link${highlight ? ' is-hl' : ''}" href="${escapeHtml(href)}" style="border-radius:${radius}" data-track-link="1" data-track-title="${escapeHtml(title)}"${ext}>
          <span class="link-icon">${renderInlineIconSvg(str('icon'), 18)}</span>
          <span class="link-body">
            <span class="link-title"><span${i18nAttrs(id, 'title', title)}>${escapeHtml(title)}</span>${badge ? `<span class="link-badge"${i18nAttrs(id, 'badge', badge, { autoPhrase: true })}>${escapeHtml(badge)}</span>` : ''}</span>
            ${subtitle ? `<span class="link-sub"${i18nAttrs(id, 'subtitle', subtitle)}>${escapeHtml(subtitle)}</span>` : ''}
          </span>
          <span class="link-arrow">${renderInlineIconSvg('arrow-up-right', 15)}</span>
        </a>`
      }

      case 'LinkTile': {
        const title = str('title') || 'Tile'
        const desc = str('description')
        const badge = str('badge')
        const href = sanitizeHref(props.url)
        const accent = Boolean(props.accent)
        const ext = isExternalHref(href) ? ' target="_blank" rel="noopener noreferrer"' : ''
        return `<a class="jr-tile redirector-link${accent ? ' is-hl' : ''}" href="${escapeHtml(href)}" style="border-radius:${radius}" data-track-link="1" data-track-title="${escapeHtml(title)}"${ext}>
          <div class="jr-tile-top">
            <span class="link-icon">${renderInlineIconSvg(str('icon'), 16)}</span>
            ${badge ? `<span class="link-badge"${i18nAttrs(id, 'badge', badge, { autoPhrase: true })}>${escapeHtml(badge)}</span>` : `<span class="link-arrow">${renderInlineIconSvg('arrow-up-right', 14)}</span>`}
          </div>
          <div class="jr-tile-title"${i18nAttrs(id, 'title', title)}>${escapeHtml(title)}</div>
          ${desc ? `<div class="jr-tile-desc"${i18nAttrs(id, 'description', desc)}>${escapeHtml(desc)}</div>` : ''}
        </a>`
      }

      case 'Metric': {
        const label = str('label')
        const value = str('value')
        const hint = str('hint')
        return `<div class="jr-metric" style="border-radius:${radius}">
          <div class="jr-metric-label">${str('icon') ? `<span class="jr-metric-ic">${renderInlineIconSvg(str('icon'), 13)}</span>` : ''}<span${i18nAttrs(id, 'label', label)}>${escapeHtml(label)}</span></div>
          <div class="jr-metric-val"${i18nAttrs(id, 'value', value)}>${escapeHtml(value)}</div>
          ${hint ? `<div class="jr-metric-hint"${i18nAttrs(id, 'hint', hint)}>${escapeHtml(hint)}</div>` : ''}
        </div>`
      }

      case 'Callout': {
        const title = str('title')
        const body = str('body')
        const tone = ['info', 'success', 'warning', 'accent'].includes(str('tone')) ? str('tone') : 'info'
        return `<div class="jr-callout jr-tone-${tone}" style="border-radius:${radius}">
          <div class="jr-callout-ic">${renderInlineIconSvg(str('icon') || 'sparkles', 16)}</div>
          <div class="jr-callout-body">
            <div class="jr-callout-title"${i18nAttrs(id, 'title', title)}>${escapeHtml(title)}</div>
            ${body ? `<div class="jr-callout-text"${i18nAttrs(id, 'body', body)}>${escapeHtml(body)}</div>` : ''}
          </div>
        </div>`
      }

      case 'Text': {
        const content = str('content')
        const variant = ['heading', 'subheading', 'body', 'muted'].includes(str('variant')) ? str('variant') : 'body'
        const align = ['left', 'center', 'right'].includes(str('align')) ? str('align') : 'left'
        return `<p class="jr-text jr-text-${variant}" style="text-align:${align}"${i18nAttrs(id, 'content', content)}>${escapeHtml(content)}</p>`
      }

      case 'BadgeGroup': {
        const items = Array.isArray(props.items) ? props.items : []
        const center = props.align === 'center'
        const pills = items.map((raw) => {
          const item = raw as { label?: string, tone?: string }
          const toneClass = item.tone === 'accent' ? ' badge-accent' : ''
          return `<span class="badge${toneClass}">${escapeHtml(item.label?.trim() || '')}</span>`
        }).join('')
        return `<div class="jr-badges${center ? ' center' : ''}">${pills}</div>`
      }

      case 'ImageCard': {
        const src = sanitizeCardImageUrl(props.src)
        if (!src) return ''
        const alt = str('alt') || 'Image'
        const caption = str('caption')
        const href = props.href ? sanitizeHref(props.href) : null
        const aspect = props.aspect === 'square' ? '1 / 1' : props.aspect === 'wide' ? '16 / 9' : 'auto'
        const inner = `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" loading="lazy" style="aspect-ratio:${aspect}">${caption ? `<figcaption>${escapeHtml(caption)}</figcaption>` : ''}`
        if (href && href !== '#') {
          const ext = isExternalHref(href) ? ' target="_blank" rel="noopener noreferrer"' : ''
          return `<a class="jr-img-card" href="${escapeHtml(href)}" style="border-radius:${radius}" data-track-link="1" data-track-title="${escapeHtml(caption || alt)}"${ext}><figure>${inner}</figure></a>`
        }
        return `<figure class="jr-img-card" style="border-radius:${radius}">${inner}</figure>`
      }

      case 'Divider': {
        const label = str('label')
        if (!label) return '<hr class="jr-divider">'
        return `<div class="jr-divider-labeled"><span${i18nAttrs(id, 'label', label)}>${escapeHtml(label)}</span></div>`
      }

      case 'ActionButton': {
        const label = str('label') || 'Action'
        const hint = str('hint')
        const variant = props.variant === 'solid' ? 'solid' : props.variant === 'outline' ? 'outline' : 'soft'
        const rawPress = el.on?.press
        const pressAction = Array.isArray(rawPress) ? rawPress[0] : rawPress
        let attrs = ''
        if (pressAction?.action === 'copy_text' && typeof pressAction.params?.text === 'string') {
          const msg = typeof pressAction.params.successMessage === 'string' ? pressAction.params.successMessage : ''
          attrs = `data-action="copy_text" data-copy-text="${escapeHtml(pressAction.params.text)}"${msg ? ` data-copy-msg="${escapeHtml(msg)}"` : ''}`
        }
        else if (pressAction?.action === 'open_url' && typeof pressAction.params?.url === 'string') {
          const safeUrl = sanitizeHref(pressAction.params.url)
          const title = typeof pressAction.params.title === 'string' ? pressAction.params.title : label
          attrs = `data-action="open_url" data-open-url="${escapeHtml(safeUrl)}" data-open-title="${escapeHtml(title)}"`
        }
        return `<button type="button" class="jr-action jr-action-${variant}" style="border-radius:${radius}" ${attrs}>
          <span class="link-icon">${renderInlineIconSvg(str('icon') || 'copy', 16)}</span>
          <span class="link-body"><span class="link-title"${i18nAttrs(id, 'label', label)}>${escapeHtml(label)}</span>${hint ? `<span class="link-sub"${i18nAttrs(id, 'hint', hint)}>${escapeHtml(hint)}</span>` : ''}</span>
        </button>`
      }

      case 'MediaHero': {
        const title = str('title') || 'Media Release'
        const subtitle = str('subtitle')
        const badge = str('badge')
        const coverSrc = sanitizeCardImageUrl(props.coverUrl)
        const heroAudioUrl = sanitizeCardImageUrl(props.audioUrl)
        const audioArtist = str('audioArtist')
        const audioTitle = str('audioTitle')
        const left = props.align === 'left'
        const coverImg = coverSrc
          ? `<img src="${escapeHtml(coverSrc)}" alt="${escapeHtml(title)}" loading="eager">`
          : `<div class="sl-cover-fallback">${renderInlineIconSvg('disc', 44)}<span>${escapeHtml(getInitials(title))}</span></div>`

        let audioHtml = ''
        if (heroAudioUrl) {
          hasAudio = true
          const badgeHtml = (audioArtist || audioTitle)
            ? `<div class="sl-audio-badge">${audioArtist ? `<div class="sl-audio-artist">${escapeHtml(audioArtist)}</div>` : ''}${audioTitle ? `<div class="sl-audio-title">${escapeHtml(audioTitle)}</div>` : ''}</div>`
            : '<span></span>'
          audioHtml = `<audio src="${escapeHtml(heroAudioUrl)}" preload="metadata"></audio>
            <div class="sl-audio-track"><div data-r-audio-bar class="sl-audio-bar" style="background:${accentColor || '#ffffff'}"></div></div>
            <div class="sl-audio-top">${badgeHtml}<span data-r-audio-time class="sl-audio-time">0:00</span></div>
            <button data-r-audio-btn type="button" class="sl-audio-btn" aria-label="播放试听">
              <svg class="ic-play" width="19" height="19" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6.5 6.3C6.5 4.95 7.98 4.12 9.13 4.82L18.88 10.52C20.01 11.18 20.01 12.82 18.88 13.48L9.13 19.18C7.98 19.88 6.5 19.05 6.5 17.7Z"/></svg>
              <svg class="ic-pause" width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6.5" y="5" width="4" height="14" rx="1.4"/><rect x="13.5" y="5" width="4" height="14" rx="1.4"/></svg>
            </button>`
        }

        return `<header class="jr-media-hero${left ? ' is-left' : ''}">
          <div class="sl-cover redirector-avatar"${heroAudioUrl ? ' data-r-audio-box="1"' : ''}>${coverImg}${audioHtml}</div>
          <div class="sl-head${left ? ' is-left' : ''}">
            ${badge ? `<span class="badge sl-badge"${i18nAttrs(id, 'badge', badge, { autoPhrase: true, field: 'badge' })}>${escapeHtml(badge)}</span>` : ''}
            <h1 class="redirector-title"${i18nAttrs(id, 'title', title, { field: 'title' })}>${escapeHtml(title)}</h1>
            ${subtitle ? `<p class="subtitle redirector-subtitle"${i18nAttrs(id, 'subtitle', subtitle, { autoPhrase: true, field: 'subtitle' })}>${escapeHtml(subtitle)}</p>` : ''}
          </div>
        </header>`
      }

      case 'ServiceList': {
        const title = str('title')
        const variant = props.variant === 'plain' ? 'plain' : props.variant === 'glass' ? 'glass' : 'card'
        return `<section class="jr-service-list jr-sl-${variant}">
          ${title ? `<div class="jr-sl-hd"${i18nAttrs(id, 'title', title)}>${escapeHtml(title)}</div>` : ''}
          <nav class="sl-list" aria-label="${escapeHtml(title || 'Services')}">${childrenHtml}</nav>
        </section>`
      }

      case 'ServiceRow': {
        const title = str('title') || 'Service'
        const subtitle = str('subtitle')
        const badge = str('badge')
        const href = sanitizeHref(props.url)
        const highlight = Boolean(props.highlight)
        const ext = isExternalHref(href) ? ' target="_blank" rel="noopener noreferrer"' : ''
        const logoSrc = sanitizeCardImageUrl(props.logoUrl)
        const brandLogoId = str('brandLogo')
        const iconName = str('icon')
        const brandLogoSvg = !logoSrc ? renderBrandLogoSvg(brandLogoId, isDark) : null
        const brandColor = !highlight ? getBrandIconColor(iconName, isDark) : undefined
        const ctaLabel = str('actionText')
          || getBrandLogoEntry(brandLogoId)?.defaultActionText
          || findBrandIconMeta(iconName)?.defaultActionText
          || '播放'
        const leftHtml = logoSrc
          ? `<img class="sl-logo" src="${escapeHtml(logoSrc)}" alt="${escapeHtml(title)}" loading="lazy">${badge ? `<span class="badge"${i18nAttrs(id, 'badge', badge, { autoPhrase: true })}>${escapeHtml(badge)}</span>` : ''}`
          : brandLogoSvg
            ? `<span class="sl-brand-wrap"><span class="sl-brand-svg">${brandLogoSvg}</span>${subtitle ? `<span class="sl-sub"${i18nAttrs(id, 'subtitle', subtitle)}>${escapeHtml(subtitle)}</span>` : ''}</span>${badge ? `<span class="badge"${i18nAttrs(id, 'badge', badge, { autoPhrase: true })}>${escapeHtml(badge)}</span>` : ''}`
            : `<span class="sl-icon"${brandColor ? ` style="color:${brandColor}"` : ''}>${renderInlineIconSvg(iconName || 'music', 24)}</span>
            <span class="sl-meta">
              <span class="sl-name"><span${i18nAttrs(id, 'title', title)}>${escapeHtml(title)}</span>${badge ? `<span class="badge"${i18nAttrs(id, 'badge', badge, { autoPhrase: true })}>${escapeHtml(badge)}</span>` : ''}</span>
              ${subtitle ? `<span class="sl-sub"${i18nAttrs(id, 'subtitle', subtitle)}>${escapeHtml(subtitle)}</span>` : ''}
            </span>`
        return `<a class="sl-row redirector-link" href="${escapeHtml(href)}" data-track-link="1" data-track-title="${escapeHtml(title)}"${ext}>
          <span class="sl-left">${leftHtml}</span>
          <span class="sl-cta${highlight ? ' is-hl' : ''}" style="border-radius:${slCtaRadius}"${i18nAttrs(id, 'actionText', ctaLabel, { autoPhrase: true })}>${escapeHtml(ctaLabel)}</span>
        </a>`
      }

      default:
        return childrenHtml
    }
  }

  return {
    html: renderNode(spec.root, 0),
    hasAudio,
  }
}

export interface RenderStaticCardOptions {
  domain: string
  analytics?: DomainAnalytics
  webAnalyticsToken?: string
}

export function renderStaticCardHtml(card: CardConfig, options: RenderStaticCardOptions): string {
  const palette = CARD_THEME_PALETTES[card.theme.preset] ?? CARD_THEME_PALETTES.minimal
  const customAccent = sanitizeCardHexColor(card.theme.accentColor)
  const accent = customAccent ?? palette.defaultAccent
  const avatarBg = customAccent ?? palette.avatarBg
  const hlBg = customAccent ?? palette.hlBg
  const hlHoverBg = customAccent ?? palette.hlHoverBg
  const hlText = customAccent ? '#ffffff' : palette.hlText
  const hlBorder = customAccent ?? palette.hlBorder

  const radius = RADIUS_MAP[card.theme.buttonStyle] ?? '12px'
  const isCompact = card.theme.layout === 'compact'
  const isJsonRender = card.renderMode === 'json-render' && Boolean(card.jsonSpec?.root && card.jsonSpec.elements)
  const isSmartLink = card.theme.layout === 'smartlink' && !isJsonRender
  const isLeftAlign = card.theme.textAlign === 'left'
  const avatarSrc = sanitizeCardImageUrl(card.avatarUrl)
  const jsonHeroCoverSrc = isJsonRender
    ? sanitizeCardImageUrl(extractMediaHeroCoverUrl(card.jsonSpec))
    : null
  const bannerUrl = sanitizeCardImageUrl(card.theme.bannerImageUrl)
  const audioUrl = sanitizeCardImageUrl(card.audioPreview?.url)

  const bgType = card.theme.backgroundType ?? 'preset'
  const safeBgColor = sanitizeCardHexColor(card.theme.backgroundColor)
  const safeBgGradient = sanitizeCardGradient(card.theme.backgroundGradient)
  const isCoverBlur = bgType === 'cover-blur'
    || (isSmartLink && bgType === 'preset' && Boolean(avatarSrc))
    || (isJsonRender && bgType === 'preset' && Boolean(jsonHeroCoverSrc))
  const safeBgImageUrl = bgType === 'image'
    ? sanitizeCardImageUrl(card.theme.backgroundImageUrl)
    : isCoverBlur
      ? (jsonHeroCoverSrc || avatarSrc || bannerUrl || sanitizeCardImageUrl(card.theme.backgroundImageUrl))
      : null
  const bgBlur = isCoverBlur
    ? Math.max(36, card.theme.backgroundBlur ?? 0)
    : Math.max(0, Math.min(24, card.theme.backgroundBlur ?? 0))
  const bgOverlayCss = isCoverBlur
    ? (palette.isDark ? 'rgba(9,9,11,0.56)' : 'rgba(244,245,249,0.46)')
    : `rgba(0,0,0,${Math.max(0, Math.min(90, card.theme.backgroundOverlayOpacity ?? 35)) / 100})`

  let pageBgCss = palette.pageBg
  if (bgType === 'solid' && safeBgColor) {
    pageBgCss = safeBgColor
  }
  else if (bgType === 'gradient' && safeBgGradient) {
    pageBgCss = safeBgGradient
  }

  const patternStyles = buildCardPatternCss(
    card.theme.backgroundPattern,
    palette.isDark || (Boolean(safeBgImageUrl) && !isCoverBlur),
  )
  const hasPattern = Object.keys(patternStyles).length > 0
  const patternInlineStyle = hasPattern
    ? Object.entries(patternStyles)
        .map(([k, v]) => `${k.replace(/[A-Z]/g, m => `-${m.toLowerCase()}`)}:${v}`)
        .join(';')
    : ''

  const surfaceStyle = card.theme.surfaceStyle ?? 'default'
  const widthKey = card.theme.cardMaxWidth ?? 'md'
  const cardMaxWidth = isSmartLink && widthKey === 'md'
    ? '400px'
    : (CARD_MAX_WIDTH_PX[widthKey] ?? CARD_MAX_WIDTH_PX.md)
  const radiusKey = card.theme.cardRadius ?? 'lg'
  const cardRadius = surfaceStyle === 'frameless'
    ? '0px'
    : (isSmartLink && radiusKey === 'lg' ? '14px' : (CARD_RADIUS_PX[radiusKey] ?? CARD_RADIUS_PX.lg))
  const shadowKey = card.theme.shadow ?? 'md'
  const cardShadow = (surfaceStyle === 'frameless' || surfaceStyle === 'outline')
    ? 'none'
    : (shadowKey === 'md'
        ? (isSmartLink ? '0 14px 36px -8px rgba(15,23,42,0.14)' : palette.cardShadow)
        : (CARD_SHADOW_CSS[shadowKey] ?? palette.cardShadow))
  const fontStack = CARD_FONT_STACK[card.theme.fontFamily ?? 'sans'] ?? CARD_FONT_STACK.sans
  const bannerHeight = CARD_BANNER_HEIGHT_PX[card.theme.bannerHeight ?? 'md'] ?? CARD_BANNER_HEIGHT_PX.md
  const avatarRadius = CARD_AVATAR_RADIUS_PX[card.theme.avatarShape ?? 'circle'] ?? CARD_AVATAR_RADIUS_PX.circle
  const smartLinkCoverRadius = card.theme.avatarShape === 'circle'
    ? '12px'
    : (CARD_AVATAR_RADIUS_PX[card.theme.avatarShape ?? 'rounded'] ?? '12px')

  let cardSurfaceCss = isSmartLink
    ? (palette.isDark
        ? 'background:rgba(24,24,27,0.92);border:1px solid rgba(255,255,255,0.08);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px)'
        : 'background:#ffffff;border:1px solid rgba(15,23,42,0.06);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px)')
    : `background:var(--card-bg);border:1px solid var(--card-border);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px)`
  if (surfaceStyle === 'solid') {
    cardSurfaceCss = palette.isDark
      ? 'background:#18181b;border:1px solid #27272a'
      : 'background:#ffffff;border:1px solid rgba(228,228,231,0.95)'
  }
  else if (surfaceStyle === 'glass') {
    cardSurfaceCss = palette.isDark
      ? 'background:rgba(24,24,27,0.62);border:1px solid rgba(255,255,255,0.14);backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px)'
      : 'background:rgba(255,255,255,0.74);border:1px solid rgba(255,255,255,0.88);backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px)'
  }
  else if (surfaceStyle === 'outline') {
    cardSurfaceCss = palette.isDark
      ? 'background:transparent;border:1.5px solid rgba(255,255,255,0.24)'
      : 'background:transparent;border:1.5px solid rgba(24,24,27,0.2)'
  }
  else if (surfaceStyle === 'frameless') {
    cardSurfaceCss = 'background:transparent;border:0;box-shadow:none'
  }

  const cardBodyPadding = surfaceStyle === 'frameless'
    ? (isCompact ? '12px 8px' : '18px 10px')
    : (isCompact ? '22px 18px' : '30px 24px')

  const hoverEffect = card.theme.buttonHoverEffect ?? 'lift'
  const linkHoverTransformCss = hoverEffect === 'scale'
    ? 'transform:scale(1.015)'
    : hoverEffect === 'glow'
      ? 'box-shadow:0 10px 26px rgba(0,0,0,0.16);filter:brightness(1.05)'
      : hoverEffect === 'none'
        ? ''
        : 'transform:translateY(-2px)'

  const sanitizedCustomCss = sanitizeCardCustomCss(card.theme.customCss)

  const resolvedAnalytics = resolveDomainAnalytics(options.analytics, options.webAnalyticsToken)
  const enableAnalytics = card.analytics.enableWebAnalytics !== false
  const analyticsHead = enableAnalytics && hasAnyAnalyticsProvider(resolvedAnalytics)
    ? buildAnalyticsHeadHtml(resolvedAnalytics, options.domain)
    : ''

  const metaTitle = card.seo.metaTitle?.trim() || `${card.title.replace(/\s+/g, ' ')} · ${options.domain}`
  const metaDesc = card.seo.metaDescription?.trim() || card.bio || card.subtitle || `${card.title.replace(/\s+/g, ' ')} 聚合页`
  const ogImage = sanitizeCardImageUrl(card.seo.ogImage) || avatarSrc || bannerUrl

  const bannerHtml = bannerUrl
    ? `<div class="card-banner redirector-banner${surfaceStyle === 'frameless' ? ' is-frameless' : ''}"><img src="${escapeHtml(bannerUrl)}" alt="${escapeHtml(card.title)}" loading="eager"></div>`
    : ''

  const socialsHtml = card.socials.length > 0
    ? `<nav class="socials${isLeftAlign ? ' socials-left' : ''}${isSmartLink ? ' sl-socials' : ''}" aria-label="Social links">${card.socials.map((s) => {
        const href = sanitizeHref(s.url)
        const meta = SOCIAL_PLATFORM_META[s.platform]
        const label = s.label?.trim() || meta?.label || s.platform
        const ext = isExternalHref(href) ? ' target="_blank" rel="noopener noreferrer"' : ''
        return `<a class="social-btn redirector-social" href="${escapeHtml(href)}" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}" data-track-link="1" data-track-title="${escapeHtml(label)}"${ext}>${renderInlineIconSvg(meta?.icon || s.platform, isSmartLink ? 15 : 18)}</a>`
      }).join('')}</nav>`
    : ''

  const i18nConfig = resolveCardI18n(card.i18n)
  const cardSubtitlePhraseKey = detectKnownPublicPhraseKey(card.subtitle)
  const cardBadgePhraseKey = detectKnownPublicPhraseKey(card.badge)

  const footerHtml = card.footerText?.trim()
    ? `<footer class="card-footer${isSmartLink ? ' sl-footer' : ''} redirector-footer" data-i18n-field="footerText">${escapeHtml(card.footerText.trim())}</footer>`
    : ''

  const langSwitcherHtml = i18nConfig.showLanguageSwitcher !== false
    ? `<div class="r-lang-wrap">
  <label class="r-lang-pill">
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>
    <select id="r-lang-select" aria-label="Language">${PUBLIC_LOCALES.map(loc => `<option value="${loc}"${loc === i18nConfig.defaultLocale ? ' selected' : ''}>${escapeHtml(PUBLIC_LOCALE_META[loc].label)}</option>`).join('')}</select>
  </label>
</div>`
    : ''

  const slCtaRadius = card.theme.buttonStyle === 'pill' ? '9999px' : card.theme.buttonStyle === 'sharp' ? '4px' : '7px'

  let mainShellHtml = ''
  let jsonHasAudio = false
  if (isSmartLink) {
    const coverImgHtml = avatarSrc
      ? `<img src="${escapeHtml(avatarSrc)}" alt="${escapeHtml(card.title)}" loading="eager">`
      : `<div class="sl-cover-fallback">${renderInlineIconSvg('disc', 44)}<span>${escapeHtml(getInitials(card.title))}</span></div>`

    const audioArtist = card.audioPreview?.artist?.trim() || ''
    const audioTitle = card.audioPreview?.title?.trim() || ''
    const audioBadgeHtml = (audioArtist || audioTitle)
      ? `<div class="sl-audio-badge">${audioArtist ? `<div class="sl-audio-artist">${escapeHtml(audioArtist)}</div>` : ''}${audioTitle ? `<div class="sl-audio-title">${escapeHtml(audioTitle)}</div>` : ''}</div>`
      : '<span></span>'

    const audioOverlayHtml = audioUrl
      ? `<audio id="r-audio" src="${escapeHtml(audioUrl)}" preload="metadata"></audio>
        <div class="sl-audio-track"><div id="r-audio-bar" class="sl-audio-bar" style="background:${customAccent || '#ffffff'}"></div></div>
        <div class="sl-audio-top">${audioBadgeHtml}<span id="r-audio-time" class="sl-audio-time">0:00</span></div>
        <button id="r-audio-btn" type="button" class="sl-audio-btn" aria-label="播放试听">
          <svg class="ic-play" width="19" height="19" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6.5 6.3C6.5 4.95 7.98 4.12 9.13 4.82L18.88 10.52C20.01 11.18 20.01 12.82 18.88 13.48L9.13 19.18C7.98 19.88 6.5 19.05 6.5 17.7Z"/></svg>
          <svg class="ic-pause" width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6.5" y="5" width="4" height="14" rx="1.4"/><rect x="13.5" y="5" width="4" height="14" rx="1.4"/></svg>
        </button>`
      : ''

    const slRowsHtml = card.links.filter(l => l.enabled !== false).map((link) => {
      const href = sanitizeHref(link.url)
      const ext = isExternalHref(href) ? ' target="_blank" rel="noopener noreferrer"' : ''
      const logoSrc = sanitizeCardImageUrl(link.logoUrl)
      const brandLogoSvg = !logoSrc ? renderBrandLogoSvg(link.brandLogo, palette.isDark) : null
      const brandColor = !link.highlight ? getBrandIconColor(link.icon, palette.isDark) : undefined
      const ctaLabel = link.actionText?.trim()
        || getBrandLogoEntry(link.brandLogo)?.defaultActionText
        || findBrandIconMeta(link.icon)?.defaultActionText
        || '播放'
      const ctaPhraseKey = detectKnownPublicPhraseKey(ctaLabel)
      const lid = escapeHtml(link.id)
      const leftHtml = logoSrc
        ? `<img class="sl-logo" src="${escapeHtml(logoSrc)}" alt="${escapeHtml(link.title)}" loading="lazy">${link.badge ? `<span class="badge" data-i18n-link="${lid}:badge">${escapeHtml(link.badge)}</span>` : ''}`
        : brandLogoSvg
          ? `<span class="sl-brand-wrap"><span class="sl-brand-svg">${brandLogoSvg}</span>${link.subtitle ? `<span class="sl-sub" data-i18n-link="${lid}:subtitle">${escapeHtml(link.subtitle)}</span>` : ''}</span>${link.badge ? `<span class="badge" data-i18n-link="${lid}:badge">${escapeHtml(link.badge)}</span>` : ''}`
          : `<span class="sl-icon"${brandColor ? ` style="color:${brandColor}"` : ''}>${renderInlineIconSvg(link.icon || 'music', 24)}</span>
          <span class="sl-meta">
            <span class="sl-name"><span data-i18n-link="${lid}:title">${escapeHtml(link.title)}</span>${link.badge ? `<span class="badge" data-i18n-link="${lid}:badge">${escapeHtml(link.badge)}</span>` : ''}</span>
            ${link.subtitle ? `<span class="sl-sub" data-i18n-link="${lid}:subtitle">${escapeHtml(link.subtitle)}</span>` : ''}
          </span>`
      return `<a class="sl-row redirector-link" href="${escapeHtml(href)}" data-track-link="1" data-track-title="${escapeHtml(link.title)}"${ext}>
        <span class="sl-left">${leftHtml}</span>
        <span class="sl-cta${link.highlight ? ' is-hl' : ''}" style="border-radius:${slCtaRadius}" data-i18n-link="${lid}:actionText"${ctaPhraseKey ? ` data-i18n-phrase="${ctaPhraseKey}"` : ''}>${escapeHtml(ctaLabel)}</span>
      </a>`
    }).join('')

    mainShellHtml = `<main class="shell sl-shell redirector-card-shell">
  <div class="sl-cover redirector-avatar">${coverImgHtml}${audioOverlayHtml}</div>
  <header class="sl-head${isLeftAlign ? ' is-left' : ''}">
    ${card.badge ? `<span class="badge sl-badge" data-i18n-field="badge"${cardBadgePhraseKey ? ` data-i18n-phrase="${cardBadgePhraseKey}"` : ''}>${escapeHtml(card.badge)}</span>` : ''}
    <h1 class="redirector-title" data-i18n-field="title">${escapeHtml(card.title)}</h1>
    ${card.subtitle ? `<p class="subtitle redirector-subtitle" data-i18n-field="subtitle"${cardSubtitlePhraseKey ? ` data-i18n-phrase="${cardSubtitlePhraseKey}"` : ''}>${escapeHtml(card.subtitle)}</p>` : ''}
    ${card.bio ? `<p class="bio redirector-bio" data-i18n-field="bio">${escapeHtml(card.bio)}</p>` : ''}
    ${socialsHtml}
  </header>
  <article class="card sl-card redirector-card">
    ${bannerHtml}
    <nav class="sl-list" aria-label="Services">${slRowsHtml}</nav>
  </article>
  ${footerHtml}
</main>`
  }
  else {
    let bodyInner = ''
    if (isJsonRender && card.jsonSpec) {
      const rendered = renderJsonRenderTree(
        card.jsonSpec as { root: string, elements: Record<string, JsonSpecElement> },
        {
          radius,
          isDark: palette.isDark,
          slCtaRadius,
          accentColor: customAccent ?? undefined,
        },
      )
      bodyInner = rendered.html
      jsonHasAudio = rendered.hasAudio
    }
    else {
      const avatarOverlapClass = bannerUrl ? ' has-banner' : ''
      const avatarHtml = avatarSrc
        ? `<img class="avatar redirector-avatar${avatarOverlapClass}" src="${escapeHtml(avatarSrc)}" alt="${escapeHtml(card.title)}" loading="eager">`
        : `<div class="avatar avatar-fallback redirector-avatar${avatarOverlapClass}">${escapeHtml(getInitials(card.title))}</div>`

      const linksHtml = card.links.filter(l => l.enabled !== false).map((link) => {
        const href = sanitizeHref(link.url)
        const ext = isExternalHref(href) ? ' target="_blank" rel="noopener noreferrer"' : ''
        const logoSrc = sanitizeCardImageUrl(link.logoUrl)
        const brandLogoSvg = !logoSrc ? renderBrandLogoSvg(link.brandLogo, palette.isDark || link.highlight) : null
        const brandColor = !link.highlight ? getBrandIconColor(link.icon, palette.isDark) : undefined
        const lid = escapeHtml(link.id)
        const iconHtml = logoSrc
          ? `<img class="link-logo" src="${escapeHtml(logoSrc)}" alt="${escapeHtml(link.title)}" loading="lazy">`
          : renderInlineIconSvg(link.icon, 18)
        const actionText = link.actionText?.trim() || ''
        const actionPhraseKey = detectKnownPublicPhraseKey(actionText)
        const rightHtml = actionText
          ? `<span class="link-cta${link.highlight ? ' is-hl' : ''}" data-i18n-link="${lid}:actionText"${actionPhraseKey ? ` data-i18n-phrase="${actionPhraseKey}"` : ''}>${escapeHtml(actionText)}</span>`
          : `<span class="link-arrow">${renderInlineIconSvg('arrow-up-right', 15)}</span>`
        if (brandLogoSvg) {
          return `<a class="link-btn redirector-link${link.highlight ? ' is-hl' : ''}" href="${escapeHtml(href)}" style="border-radius:${radius}" data-track-link="1" data-track-title="${escapeHtml(link.title)}"${ext}>
          <span class="link-body">
            <span class="link-brand-row"><span class="link-brand-svg">${brandLogoSvg}</span>${link.badge ? `<span class="link-badge" data-i18n-link="${lid}:badge">${escapeHtml(link.badge)}</span>` : ''}</span>
            ${link.subtitle ? `<span class="link-sub" data-i18n-link="${lid}:subtitle">${escapeHtml(link.subtitle)}</span>` : ''}
          </span>
          ${rightHtml}
        </a>`
        }
        return `<a class="link-btn redirector-link${link.highlight ? ' is-hl' : ''}" href="${escapeHtml(href)}" style="border-radius:${radius}" data-track-link="1" data-track-title="${escapeHtml(link.title)}"${ext}>
          <span class="link-icon"${brandColor ? ` style="color:${brandColor}"` : ''}>${iconHtml}</span>
          <span class="link-body">
            <span class="link-title"><span data-i18n-link="${lid}:title">${escapeHtml(link.title)}</span>${link.badge ? `<span class="link-badge" data-i18n-link="${lid}:badge">${escapeHtml(link.badge)}</span>` : ''}</span>
            ${link.subtitle ? `<span class="link-sub" data-i18n-link="${lid}:subtitle">${escapeHtml(link.subtitle)}</span>` : ''}
          </span>
          ${rightHtml}
        </a>`
      }).join('')

      bodyInner = `
        <header class="profile${isLeftAlign ? ' profile-align-left' : ''}">
          ${avatarHtml}
          <div class="profile-meta">
            <div class="title-row"><h1 class="redirector-title" data-i18n-field="title">${escapeHtml(card.title)}</h1>${card.badge ? `<span class="badge" data-i18n-field="badge"${cardBadgePhraseKey ? ` data-i18n-phrase="${cardBadgePhraseKey}"` : ''}>${escapeHtml(card.badge)}</span>` : ''}</div>
            ${card.subtitle ? `<p class="subtitle redirector-subtitle" data-i18n-field="subtitle"${cardSubtitlePhraseKey ? ` data-i18n-phrase="${cardSubtitlePhraseKey}"` : ''}>${escapeHtml(card.subtitle)}</p>` : ''}
            ${card.bio ? `<p class="bio redirector-bio" data-i18n-field="bio">${escapeHtml(card.bio)}</p>` : ''}
          </div>
        </header>
        ${socialsHtml}
        <div class="links-list">${linksHtml}</div>
      `
    }

    mainShellHtml = `<main class="shell redirector-card-shell">
  <article class="card redirector-card">
    ${bannerHtml}
    <div class="card-body">
      ${bodyInner}
      ${footerHtml}
    </div>
  </article>
</main>`
  }

  const bgImageLayerHtml = safeBgImageUrl
    ? `<div class="bg-layer" aria-hidden="true"><div class="bg-image" style="background-image:${escapeHtml(formatCssUrlValue(safeBgImageUrl))};${bgBlur > 0 ? `filter:blur(${bgBlur}px)${isCoverBlur ? ' saturate(1.22)' : ''};transform:scale(${isCoverBlur ? '1.22' : '1.06'});` : ''}"></div><div class="bg-scrim" style="background:${bgOverlayCss}"></div></div>`
    : ''

  const patternLayerHtml = hasPattern
    ? `<div class="bg-pattern" aria-hidden="true" style="${escapeHtml(patternInlineStyle)}"></div>`
    : ''

  const runtimeScript = buildCardRuntimeScript({
    domain: options.domain,
    slug: card.slug,
    analytics: resolvedAnalytics,
    enableAnalytics,
    hasAudioPreview: Boolean((isSmartLink && audioUrl) || jsonHasAudio),
    i18n: i18nConfig,
    specI18n: isJsonRender && card.jsonSpec
      ? extractSpecI18n(card.jsonSpec as { state?: Record<string, unknown> })
      : undefined,
  })

  const slDivider = palette.isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)'
  const slRowHover = palette.isDark ? 'rgba(255,255,255,0.04)' : 'rgba(15,23,42,0.025)'
  const slCtaBg = palette.isDark ? 'rgba(255,255,255,0.12)' : '#e9eef5'
  const slCtaHover = palette.isDark ? 'rgba(255,255,255,0.2)' : '#dce3ef'
  const slCtaText = palette.isDark ? '#f4f4f5' : '#1e293b'

  return `<!doctype html>
<html lang="${escapeHtml(i18nConfig.defaultLocale)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(metaTitle)}</title>
<meta name="description" content="${escapeHtml(metaDesc)}">
<meta property="og:title" content="${escapeHtml(metaTitle)}">
<meta property="og:description" content="${escapeHtml(metaDesc)}">
<meta property="og:type" content="website">
${ogImage ? `<meta property="og:image" content="${escapeHtml(ogImage)}">` : ''}
${card.seo.noindex ? '<meta name="robots" content="noindex,nofollow">' : ''}
${analyticsHead}
<style>
:root{--accent:${accent};--avatar-bg:${avatarBg};--card-bg:${palette.cardBg};--card-border:${palette.cardBorder};--title:${palette.titleColor};--sub:${palette.subtitleColor};--bio:${palette.bioColor};--link-bg:${palette.linkBg};--link-hover:${palette.linkHoverBg};--link-text:${palette.linkText};--link-border:${palette.linkBorder};--hl-bg:${hlBg};--hl-hover:${hlHoverBg};--hl-text:${hlText};--hl-border:${hlBorder};--hl-shadow:${palette.hlShadow};--social-bg:${palette.socialBg};--social-hover:${palette.socialHoverBg};--social-text:${palette.socialText};--social-border:${palette.socialBorder};--footer:${palette.footerColor};--badge-bg:${palette.badgeBg};--badge-text:${palette.badgeText};--badge-border:${palette.badgeBorder};--muted:${palette.mutedSurface};--sl-divider:${slDivider};--sl-row-hover:${slRowHover};--sl-cta-bg:${slCtaBg};--sl-cta-hover:${slCtaHover};--sl-cta-text:${slCtaText}}
*{box-sizing:border-box}
body{margin:0;position:relative;min-height:100dvh;display:flex;align-items:center;justify-content:center;padding:${isCompact ? '20px 14px' : '32px 16px'};font-family:${fontStack};background:${pageBgCss};color:${palette.pageText};-webkit-font-smoothing:antialiased;overflow-x:clip}
.bg-layer,.bg-pattern{position:fixed;inset:0;pointer-events:none;z-index:0;overflow:hidden}
.bg-image{position:absolute;inset:0;background-size:cover;background-position:center}
.bg-scrim{position:absolute;inset:0}
.shell{position:relative;z-index:1;width:100%;max-width:${cardMaxWidth}}
.card{${cardSurfaceCss};box-shadow:${cardShadow};border-radius:${cardRadius};overflow:hidden}
.card-banner{width:100%;height:${bannerHeight};overflow:hidden}
.card-banner.is-frameless{border-radius:16px;margin-bottom:8px}
.card-banner img{display:block;width:100%;height:100%;object-fit:cover}
.card-body{padding:${cardBodyPadding}}
.profile{display:flex;flex-direction:column;align-items:center;text-align:center;gap:12px;margin-bottom:18px}
.profile-align-left{align-items:flex-start;text-align:left}
.profile-align-left .title-row{justify-content:flex-start}
.profile-left{flex-direction:row;align-items:center;text-align:left;gap:14px}
.avatar{width:${isCompact ? '64px' : '76px'};height:${isCompact ? '64px' : '76px'};border-radius:${avatarRadius};object-fit:cover;border:2px solid var(--card-border);box-shadow:0 8px 22px -6px rgba(15,23,42,0.18);flex-shrink:0}
.avatar.has-banner{margin-top:${isCompact ? '-48px' : '-56px'};border:4px solid ${palette.isDark ? '#18181b' : '#ffffff'};position:relative;z-index:1}
.avatar-fallback{display:grid;place-items:center;background:var(--avatar-bg);color:#fff;font-size:24px;font-weight:700;letter-spacing:.02em}
.profile-meta{min-width:0}
.title-row{display:flex;align-items:center;justify-content:center;gap:8px;flex-wrap:wrap}
.profile-left .title-row{justify-content:flex-start}
h1{margin:0;font-size:${isCompact ? '20px' : '22px'};line-height:1.25;font-weight:700;color:var(--title);letter-spacing:-.01em;white-space:pre-line}
.subtitle{margin:4px 0 0;font-size:13px;font-weight:500;color:var(--sub)}
.bio{margin:8px 0 0;font-size:14px;line-height:1.6;color:var(--bio);white-space:pre-line}
.badge{display:inline-flex;align-items:center;gap:4px;font-size:11px;font-weight:600;padding:2px 8px;border-radius:9999px;background:var(--badge-bg);color:var(--badge-text);border:1px solid var(--badge-border)}
.badge-accent{background:var(--accent);color:#fff;border-color:transparent}
.socials{display:flex;align-items:center;justify-content:center;gap:10px;flex-wrap:wrap;margin-bottom:18px}
.socials-left{justify-content:flex-start}
.sl-socials{margin:12px 0 0}
.social-btn{width:40px;height:40px;border-radius:9999px;display:grid;place-items:center;text-decoration:none;background:var(--social-bg);color:var(--social-text);border:1px solid var(--social-border);transition:transform .15s ease,background .15s ease}
.sl-socials .social-btn{width:34px;height:34px}
.social-btn:hover{background:var(--social-hover);transform:translateY(-2px)}
.links-list{display:flex;flex-direction:column;gap:10px}
.link-btn,.jr-action{width:100%;display:flex;align-items:center;gap:12px;padding:${isCompact ? '11px 14px' : '13px 15px'};text-decoration:none;background:var(--link-bg);color:var(--link-text);border:1px solid var(--link-border);transition:transform .15s ease,background .15s ease,box-shadow .15s ease,filter .15s ease;cursor:pointer;font:inherit;text-align:left}
.link-btn:hover,.jr-action:hover{background:var(--link-hover);${linkHoverTransformCss}}
.link-btn.is-hl,.jr-tile.is-hl,.jr-action-solid{background:var(--hl-bg);color:var(--hl-text);border-color:var(--hl-border);box-shadow:var(--hl-shadow)}
.link-btn.is-hl:hover,.jr-tile.is-hl:hover,.jr-action-solid:hover{background:var(--hl-hover)}
.jr-action-outline{background:transparent}
.link-icon{width:34px;height:34px;border-radius:10px;display:grid;place-items:center;background:var(--muted);flex-shrink:0}
.link-logo{width:20px;height:20px;object-fit:contain}
.is-hl .link-icon,.jr-action-solid .link-icon{background:rgba(255,255,255,0.18)}
.link-body{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.link-title{font-size:14px;font-weight:600;display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.link-sub{font-size:12px;opacity:.72;line-height:1.4;overflow:hidden;text-overflow:ellipsis}
.link-badge{font-size:10px;font-weight:700;padding:1px 6px;border-radius:9999px;background:var(--muted);letter-spacing:.02em}
.link-arrow{opacity:.55;flex-shrink:0;display:grid;place-items:center}
.link-cta{flex-shrink:0;font-size:12px;font-weight:600;padding:5px 11px;border-radius:6px;background:var(--sl-cta-bg);color:var(--sl-cta-text)}
.link-cta.is-hl{background:rgba(255,255,255,0.2);color:#fff}
.sl-shell{display:flex;flex-direction:column;align-items:center}
.sl-cover{position:relative;width:216px;height:216px;border-radius:${smartLinkCoverRadius};overflow:hidden;box-shadow:0 18px 40px -10px rgba(0,0,0,0.3);flex-shrink:0}
.sl-cover img{display:block;width:100%;height:100%;object-fit:cover}
.sl-cover-fallback{width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;background:var(--avatar-bg);color:#fff;font-size:18px;font-weight:700}
.sl-audio-track{position:absolute;top:0;left:0;right:0;height:2.5px;background:rgba(255,255,255,0.16)}
.sl-audio-bar{height:100%;width:0%;transition:width .15s linear}
.sl-audio-top{position:absolute;top:10px;left:10px;right:10px;display:flex;align-items:flex-start;justify-content:space-between;gap:8px;pointer-events:none}
.sl-audio-badge{max-width:66%;background:rgba(0,0,0,0.5);border:1px solid rgba(255,255,255,0.12);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);color:#fff;padding:4px 9px;border-radius:8px;text-align:left}
.sl-audio-artist{font-size:10px;opacity:.85;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;line-height:1.25}
.sl-audio-title{font-size:11px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;line-height:1.25;margin-top:2px}
.sl-audio-time{background:rgba(0,0,0,0.5);border:1px solid rgba(255,255,255,0.12);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);color:#fff;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:10px;font-weight:500;padding:3px 8px;border-radius:9999px}
.sl-audio-btn{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:48px;height:48px;padding:0;border-radius:9999px;border:1px solid rgba(255,255,255,0.25);background:rgba(15,15,18,0.55);backdrop-filter:blur(12px) saturate(1.4);-webkit-backdrop-filter:blur(12px) saturate(1.4);color:#fff;display:grid;place-items:center;cursor:pointer;transition:transform .2s ease,background .2s ease,border-color .2s ease;box-shadow:0 10px 26px -4px rgba(0,0,0,0.45),inset 0 1px 0 rgba(255,255,255,0.22)}
.sl-audio-btn:hover{background:rgba(15,15,18,0.72);border-color:rgba(255,255,255,0.4);transform:translate(-50%,-50%) scale(1.07)}
.sl-audio-btn:active{transform:translate(-50%,-50%) scale(0.95)}
.sl-audio-btn.is-playing{background:rgba(15,15,18,0.42)}
.sl-audio-btn.is-playing:hover{background:rgba(15,15,18,0.65)}
.sl-audio-btn .ic-pause{display:none}
.sl-audio-btn.is-playing .ic-play{display:none}
.sl-audio-btn.is-playing .ic-pause{display:block}
.sl-head{width:100%;margin-top:16px;padding:0 8px;display:flex;flex-direction:column;align-items:center;text-align:center}
.sl-head.is-left{align-items:flex-start;text-align:left}
.sl-head.is-left .title-row{justify-content:flex-start}
.sl-badge{margin-bottom:6px}
.sl-head h1{font-size:20px;font-weight:800;line-height:1.3}
.sl-card{width:100%;margin-top:20px}
.sl-list{display:flex;flex-direction:column}
.sl-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 18px;text-decoration:none;color:var(--title);transition:background .15s ease}
.sl-row+.sl-row{border-top:1px solid var(--sl-divider)}
.sl-row:hover{background:var(--sl-row-hover)}
.sl-left{display:flex;align-items:center;gap:12px;min-width:0;flex:1}
.sl-logo{height:28px;max-width:155px;object-fit:contain;flex-shrink:0}
.sl-brand-wrap{display:flex;flex-direction:column;align-items:flex-start;min-width:0}
.sl-brand-svg,.link-brand-svg{display:inline-flex;align-items:center;height:28px;max-width:175px;flex-shrink:0}
.link-brand-svg{height:24px}
.sl-brand-svg svg,.link-brand-svg svg{display:block;max-width:100%;max-height:100%;width:auto}
.link-brand-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.sl-icon{width:32px;height:32px;display:grid;place-items:center;flex-shrink:0}
.sl-meta{min-width:0;display:flex;flex-direction:column;gap:2px;text-align:left}
.sl-name{font-size:15px;font-weight:700;letter-spacing:-.01em;display:flex;align-items:center;gap:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sl-sub{font-size:11px;opacity:.65;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sl-cta{flex-shrink:0;font-size:12px;font-weight:600;padding:7px 14px;background:var(--sl-cta-bg);color:var(--sl-cta-text);transition:background .15s ease}
.sl-row:hover .sl-cta:not(.is-hl){background:var(--sl-cta-hover)}
.sl-cta.is-hl{background:var(--hl-bg);color:var(--hl-text)}
.sl-footer{margin-top:18px;font-size:11px;line-height:1.6;max-width:92%}
.jr-media-hero{display:flex;flex-direction:column;align-items:center;width:100%}
.jr-media-hero.is-left{align-items:flex-start}
.jr-service-list{width:100%;overflow:hidden;border-radius:14px}
.jr-sl-card{background:${palette.isDark ? 'rgba(24,24,27,0.92)' : '#ffffff'};border:1px solid ${palette.isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.06)'};box-shadow:${palette.isDark ? '0 14px 36px -8px rgba(0,0,0,0.45)' : '0 14px 36px -8px rgba(15,23,42,0.14)'}}
.jr-sl-glass{background:${palette.isDark ? 'rgba(24,24,27,0.72)' : 'rgba(255,255,255,0.8)'};border:1px solid ${palette.isDark ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.85)'};backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);box-shadow:0 14px 36px -8px rgba(15,23,42,0.14)}
.jr-sl-plain{background:transparent;border:0;box-shadow:none}
.jr-sl-hd{padding:10px 18px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--sub);border-bottom:1px solid var(--sl-divider);text-align:left}
.jr-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}
.jr-grid-1{grid-template-columns:1fr}
.jr-grid-3{grid-template-columns:repeat(3,minmax(0,1fr))}
@media(max-width:420px){.jr-grid-3{grid-template-columns:repeat(2,minmax(0,1fr))}}
.jr-section{border:1px solid var(--link-border)}
.jr-sec-subtle{background:var(--muted)}
.jr-sec-outline{background:transparent}
.jr-sec-accent{background:var(--muted);border-color:var(--accent)}
.jr-sec-hd{margin-bottom:10px}
.jr-sec-title{font-size:13px;font-weight:700;color:var(--title)}
.jr-sec-sub{font-size:12px;color:var(--bio);margin-top:2px}
.jr-tile{display:flex;flex-direction:column;gap:6px;padding:13px;text-decoration:none;background:var(--link-bg);color:var(--link-text);border:1px solid var(--link-border);transition:transform .15s ease,background .15s ease,box-shadow .15s ease,filter .15s ease}
.jr-tile:hover{background:var(--link-hover);${linkHoverTransformCss}}
.jr-tile-top{display:flex;align-items:center;justify-content:space-between;gap:8px}
.jr-tile-title{font-size:14px;font-weight:600;line-height:1.3}
.jr-tile-desc{font-size:12px;opacity:.74;line-height:1.4}
.jr-metric{padding:12px;background:var(--link-bg);border:1px solid var(--link-border)}
.jr-metric-label{display:flex;align-items:center;gap:5px;font-size:11px;color:var(--sub);font-weight:500}
.jr-metric-ic{display:inline-flex}
.jr-metric-val{font-size:20px;font-weight:700;color:var(--title);margin-top:4px;letter-spacing:-.02em}
.jr-metric-hint{font-size:11px;color:var(--bio);margin-top:2px}
.jr-callout{display:flex;align-items:flex-start;gap:10px;padding:12px 14px;background:var(--muted);border:1px solid var(--link-border)}
.jr-tone-accent{border-color:var(--accent)}
.jr-tone-success{border-color:rgba(16,185,129,.45)}
.jr-tone-warning{border-color:rgba(245,158,11,.45)}
.jr-callout-ic{color:var(--accent);flex-shrink:0;margin-top:1px}
.jr-callout-title{font-size:13px;font-weight:700;color:var(--title)}
.jr-callout-text{font-size:12px;color:var(--bio);margin-top:3px;line-height:1.5}
.jr-text{margin:0;line-height:1.55}
.jr-text-heading{font-size:17px;font-weight:700;color:var(--title)}
.jr-text-subheading{font-size:14px;font-weight:600;color:var(--title)}
.jr-text-body{font-size:13px;color:var(--bio)}
.jr-text-muted{font-size:12px;color:var(--footer)}
.jr-badges{display:flex;flex-wrap:wrap;gap:6px}
.jr-badges.center{justify-content:center}
.jr-img-card{display:block;margin:0;overflow:hidden;border:1px solid var(--link-border);background:var(--link-bg);text-decoration:none;color:inherit}
.jr-img-card figure{margin:0}
.jr-img-card img{display:block;width:100%;object-fit:cover}
.jr-img-card figcaption{padding:8px 12px;font-size:12px;color:var(--bio)}
.jr-divider{border:0;border-top:1px solid var(--link-border);margin:6px 0}
.jr-divider-labeled{display:flex;align-items:center;gap:10px;color:var(--footer);font-size:11px;margin:4px 0}
.jr-divider-labeled::before,.jr-divider-labeled::after{content:"";flex:1;height:1px;background:var(--link-border)}
.card-footer{margin-top:20px;text-align:center;font-size:12px;color:var(--footer);white-space:pre-line}
.r-lang-wrap{position:fixed;top:14px;right:14px;z-index:20}
.r-lang-pill{display:inline-flex;align-items:center;gap:5px;padding:5px 10px;border-radius:9999px;font-size:12px;font-weight:500;background:${palette.isDark ? 'rgba(24,24,27,0.72)' : 'rgba(255,255,255,0.78)'};color:${palette.isDark ? '#f4f4f5' : '#18181b'};border:1px solid ${palette.isDark ? 'rgba(255,255,255,0.14)' : 'rgba(15,23,42,0.1)'};backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);box-shadow:0 4px 14px rgba(0,0,0,0.08)}
.r-lang-pill select{appearance:none;-webkit-appearance:none;background:transparent;border:0;color:inherit;font:inherit;cursor:pointer;outline:none;padding-right:2px}
.r-lang-pill select option{background:${palette.isDark ? '#18181b' : '#ffffff'};color:${palette.isDark ? '#f4f4f5' : '#18181b'}}
.r-toast{position:fixed;bottom:20px;left:50%;transform:translate(-50%,16px);background:#18181b;color:#fff;padding:8px 16px;border-radius:9999px;font-size:13px;opacity:0;pointer-events:none;transition:opacity .2s ease,transform .2s ease;box-shadow:0 8px 24px rgba(0,0,0,.25);z-index:20}
.r-toast.show{opacity:1;transform:translate(-50%,0)}
${sanitizedCustomCss ? `\n/* Custom CSS */\n${sanitizedCustomCss}` : ''}
</style>
</head>
<body class="redirector-card-page">
${bgImageLayerHtml}
${patternLayerHtml}
${langSwitcherHtml}
${mainShellHtml}
<div id="r-toast" class="r-toast" role="status" aria-live="polite"></div>
${runtimeScript}
</body>
</html>
`
}

export function renderStaticLandingHtml(
  domainConfig: Pick<PublicDomainConfig, 'domain' | 'displayName' | 'customPages' | 'analytics' | 'webAnalyticsToken'>,
  enabledCards: CardConfig[],
): string {
  const title = domainConfig.customPages?.landingTitle?.trim() || domainConfig.displayName || domainConfig.domain
  const description = domainConfig.customPages?.landingDescription?.trim()
    || '边缘短链与聚合卡片分发节点 · 由 Cloudflare Workers Static Assets 零额度驱动'
  const resolvedAnalytics = resolveDomainAnalytics(domainConfig.analytics, domainConfig.webAnalyticsToken)
  const analyticsHead = hasAnyAnalyticsProvider(resolvedAnalytics)
    ? buildAnalyticsHeadHtml(resolvedAnalytics, domainConfig.domain)
    : ''

  const hasPostHog = Boolean(resolvedAnalytics.posthog.apiKey && isSafeAnalyticsHttpUrl(resolvedAnalytics.posthog.apiHost))
  const hasCustomBeacon = Boolean(
    resolvedAnalytics.customBeacon.endpointUrl && isSafeAnalyticsHttpUrl(resolvedAnalytics.customBeacon.endpointUrl),
  )
  let landingAnalyticsScript = ''
  if (hasPostHog || hasCustomBeacon) {
    const scriptLines = [
      '(function(){',
      buildInlinePostHogHelpersJs({
        posthogApiKey: hasPostHog ? resolvedAnalytics.posthog.apiKey : '',
        posthogApiHost: hasPostHog ? resolvedAnalytics.posthog.apiHost : '',
        domain: domainConfig.domain,
        fallbackPathname: '/',
        sourceTag: 'redirector-landing-static',
      }),
      hasPostHog
        ? 'var __rPageStart=Date.now(),__rLeftSent=false;__rPhSend("$pageview",{redirector_page:"landing"},false);function __rSendLeave(){if(__rLeftSent)return;__rLeftSent=true;var dur=Math.max(0,Math.round((Date.now()-__rPageStart)/100)/10);__rPhSend("$pageleave",{redirector_page:"landing",$prev_pageview_duration:dur},true);}window.addEventListener("pagehide",__rSendLeave);document.addEventListener("visibilitychange",function(){if(document.visibilityState==="hidden")__rSendLeave();});'
        : '',
      hasCustomBeacon
        ? `__rSend(${safeInlineJson(resolvedAnalytics.customBeacon.endpointUrl)},{event:"landing_view",domain:${safeInlineJson(domainConfig.domain)},path:location.pathname||"/",url:location.href,referrer:document.referrer||"",ts:new Date().toISOString()},"application/json",true);`
        : '',
      '})();',
    ]
    landingAnalyticsScript = `<script>${scriptLines.filter(Boolean).join('\n')}</script>\n`
  }

  const cardsHtml = enabledCards.length > 0
    ? `<section class="cards"><h2>聚合卡片</h2><div class="grid">${enabledCards.map(card => `
        <a class="item" href="/${escapeHtml(card.slug)}">
          <div class="item-head"><strong>${escapeHtml(card.title)}</strong><code>/${escapeHtml(card.slug)}</code></div>
          ${(card.bio || card.subtitle) ? `<p>${escapeHtml(card.bio || card.subtitle || '')}</p>` : ''}
        </a>`).join('')}</div></section>`
    : ''

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeHtml(description)}">
${analyticsHead}
<style>
:root{color-scheme:light dark}
*{box-sizing:border-box}
body{margin:0;min-height:100dvh;display:flex;align-items:center;justify-content:center;padding:32px 16px;font-family:ui-sans-serif,system-ui,-apple-system,"PingFang SC",sans-serif;background:#fafafa;color:#18181b}
@media(prefers-color-scheme:dark){body{background:#09090b;color:#f4f4f5}.panel{background:#18181b;border-color:#27272a}.item{background:#09090b;border-color:#27272a}.item:hover{border-color:#52525b}code{background:#27272a;color:#e4e4e7}}
.panel{width:100%;max-width:600px;background:#fff;border:1px solid #e4e4e7;border-radius:20px;padding:32px 28px;text-align:center}
.pill{display:inline-block;font-size:12px;font-weight:600;padding:3px 10px;border-radius:9999px;background:rgba(16,185,129,.12);color:#10b981;margin-bottom:14px}
h1{margin:0;font-size:28px;font-weight:700;letter-spacing:-.02em}
.desc{margin:10px auto 0;max-width:460px;font-size:14px;line-height:1.65;opacity:.75}
.cards{margin-top:26px;text-align:left}
.cards h2{margin:0 0 10px;font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:.06em;opacity:.55}
.grid{display:grid;gap:10px}
.item{display:block;padding:14px 16px;border-radius:12px;border:1px solid #e4e4e7;background:#fafafa;text-decoration:none;color:inherit;transition:border-color .15s ease,transform .15s ease}
.item:hover{border-color:#a1a1aa;transform:translateY(-1px)}
.item-head{display:flex;align-items:center;justify-content:space-between;gap:8px}
.item p{margin:6px 0 0;font-size:12px;opacity:.72;line-height:1.45}
code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;padding:2px 6px;border-radius:6px;background:#f4f4f5}
</style>
</head>
<body>
<main class="panel">
  <span class="pill">${escapeHtml(domainConfig.domain)}</span>
  <h1>${escapeHtml(title)}</h1>
  <p class="desc">${escapeHtml(description)}</p>
  ${cardsHtml}
</main>
${landingAnalyticsScript}</body>
</html>
`
}

export function renderStaticBlankHtml(): string {
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title></title>
</head>
<body></body>
</html>
`
}

export function renderStatic404Html(
  domainConfig: Pick<PublicDomainConfig, 'domain' | 'displayName' | 'customPages' | 'homeMode'>,
): string {
  const mode = domainConfig.customPages?.notFoundMode ?? 'blank'
  if (mode === 'blank') {
    return renderStaticBlankHtml()
  }

  const title = domainConfig.customPages?.notFoundTitle?.trim() || '链接不存在或已失效'
  const description = domainConfig.customPages?.notFoundDescription?.trim()
    || '您访问的短链或聚合页面可能已过期、被移除，或路径拼写有误。'
  const showHomeLink = domainConfig.customPages?.notFoundShowHomeLink !== false
    && domainConfig.homeMode !== '404'

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>404 · ${escapeHtml(title)}</title>
<style>
:root{color-scheme:light dark}
body{margin:0;min-height:100dvh;display:grid;place-items:center;padding:24px;font-family:ui-sans-serif,system-ui,-apple-system,"PingFang SC",sans-serif;background:#fafafa;color:#18181b}
@media(prefers-color-scheme:dark){body{background:#09090b;color:#f4f4f5}.btn{background:#f4f4f5;color:#09090b}}
.box{text-align:center;max-width:420px}
.code{font-size:64px;font-weight:800;letter-spacing:-.04em;opacity:.14;line-height:1;margin:0}
h1{margin:12px 0 8px;font-size:20px;font-weight:700}
p{margin:0;font-size:14px;line-height:1.65;opacity:.7}
.btn{display:inline-block;margin-top:20px;padding:9px 18px;border-radius:10px;background:#18181b;color:#fff;text-decoration:none;font-size:13px;font-weight:600}
</style>
</head>
<body>
<main class="box">
  <p class="code">404</p>
  <h1>${escapeHtml(title)}</h1>
  <p>${escapeHtml(description)}</p>
  ${showHomeLink ? '<a class="btn" href="/">返回首页</a>' : ''}
</main>
</body>
</html>
`
}

export function buildDirectUploadSiteBundle(params: {
  domainConfig: DomainConfigRecord | PublicDomainConfig
  routes: RedirectRule[]
  cards: CardConfig[]
  globalSettings?: Pick<SystemSettingsRecord, 'defaultAnalytics' | 'defaultRedirectStatus' | 'defaultCacheMaxAgeSeconds'>
  now?: Date
}): DirectUploadSiteBundle {
  const { domainConfig, routes, cards, globalSettings, now } = params
  const enabledCards = cards.filter(c => c.enabled)
  const effectiveAnalytics = mergeDomainAnalytics(
    globalSettings?.defaultAnalytics,
    domainConfig.analytics,
    domainConfig.webAnalyticsToken,
  )

  const redirects = generateRedirectsFile(routes, {
    domain: domainConfig.domain,
    cardSlugs: enabledCards.map(c => c.slug),
    homeMode: domainConfig.homeMode,
    homeRedirectUrl: domainConfig.homeRedirectUrl,
    homeRedirectStatus: domainConfig.defaultRedirectStatus ?? globalSettings?.defaultRedirectStatus ?? 302,
    webAnalyticsToken: effectiveAnalytics.cloudflare.token,
    analytics: effectiveAnalytics,
    now,
  })

  const headers = generateHeadersFile({
    domain: domainConfig.domain,
    cacheMaxAgeSeconds: domainConfig.cacheMaxAgeSeconds ?? globalSettings?.defaultCacheMaxAgeSeconds ?? 60,
    enableAdmin: false,
  })

  const errors: RedirectConflictError[] = [
    ...redirects.errors,
    ...headers.errors.map(message => ({ code: 'LINE_TOO_LONG' as const, message })),
  ]

  const files: StaticSiteBundleFile[] = []
  const effectiveConfig = {
    ...domainConfig,
    analytics: effectiveAnalytics,
    webAnalyticsToken: effectiveAnalytics.cloudflare.token,
  }

  // 1. Root page `/index.html` (omitted for `404` so CF serves real HTTP 404 via /404.html,
  //    and omitted for `redirect` so `_redirects` `/ <target> <status>` handles root cleanly)
  if (domainConfig.homeMode === 'blank') {
    files.push({
      path: '/index.html',
      content: renderStaticBlankHtml(),
      contentType: 'text/html; charset=utf-8',
    })
  }
  else if (domainConfig.homeMode === 'card') {
    const homeCard = enabledCards.find(c => c.slug === domainConfig.homeCardSlug) ?? enabledCards[0]
    files.push({
      path: '/index.html',
      content: homeCard
        ? renderStaticCardHtml(homeCard, {
            domain: domainConfig.domain,
            analytics: effectiveAnalytics,
          })
        : renderStaticLandingHtml(effectiveConfig, enabledCards),
      contentType: 'text/html; charset=utf-8',
    })
  }
  else if (domainConfig.homeMode === 'landing' || (domainConfig.homeMode === 'redirect' && !domainConfig.homeRedirectUrl?.trim())) {
    files.push({
      path: '/index.html',
      content: renderStaticLandingHtml(effectiveConfig, enabledCards),
      contentType: 'text/html; charset=utf-8',
    })
  }

  // 2. Always emit `/404.html` for `not_found_handling: "404-page"`
  files.push({
    path: '/404.html',
    content: renderStatic404Html(effectiveConfig),
    contentType: 'text/html; charset=utf-8',
  })

  // 3. Emit enabled aggregator cards at `/{slug}/index.html`
  for (const card of enabledCards) {
    files.push({
      path: `/${card.slug}/index.html`,
      content: renderStaticCardHtml(card, {
        domain: domainConfig.domain,
        analytics: effectiveAnalytics,
      }),
      contentType: 'text/html; charset=utf-8',
    })
  }

  // 4. Emit tracked static redirect pages `<source>.html` (served at `<source>` with HTTP 200)
  for (const tracked of redirects.trackedRoutes) {
    files.push({
      path: tracked.outputFile,
      content: generateTrackingRedirectHtml({
        source: tracked.source,
        target: tracked.target,
        domain: domainConfig.domain,
        analytics: effectiveAnalytics,
      }),
      contentType: 'text/html; charset=utf-8',
    })
  }

  return {
    files,
    redirectsContent: redirects.content,
    headersContent: headers.content,
    staticRedirects: redirects.staticCount,
    dynamicRedirects: redirects.dynamicCount,
    trackedPagesCount: redirects.trackedRoutes.length,
    enabledCardsCount: enabledCards.length,
    warnings: redirects.warnings,
    errors,
  }
}
