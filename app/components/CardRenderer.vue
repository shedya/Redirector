<script setup lang="ts">
import type { CSSProperties } from 'vue'
import { extractMediaHeroCoverUrl } from '~~/shared/json-render/card-catalog'
import {
  resolveCardI18n,
  sanitizeCardCustomCss,
  type CardButtonHover,
  type CardConfig,
  type CardLinkItem,
  type CardSocialItem,
} from '~~/shared/schemas/card'
import type { DomainAnalytics } from '~~/shared/schemas/domain'
import { sendClientAnalyticsBeacon } from '~~/shared/utils/analytics'
import {
  findBrandIconMeta,
  getBrandIconColor,
} from '~~/shared/utils/brand-icons'
import {
  getBrandLogoEntry,
  renderBrandLogoSvg,
} from '~~/shared/utils/brand-logos'
import {
  BUTTON_RADIUS_CLASS,
  CARD_AVATAR_RADIUS_PX,
  CARD_BANNER_HEIGHT_PX,
  CARD_FONT_STACK,
  CARD_MAX_WIDTH_PX,
  CARD_RADIUS_PX,
  CARD_SHADOW_CSS,
  CARD_THEMES,
  CARD_THEME_PALETTES,
  SOCIAL_PLATFORM_META,
  buildCardPatternCss,
  formatCssUrlValue,
  sanitizeCardGradient,
  sanitizeCardHexColor,
  sanitizeCardImageUrl,
} from '~~/shared/utils/card-themes'
import {
  PUBLIC_LOCALES,
  PUBLIC_LOCALE_META,
  PUBLIC_UI_STRINGS,
  resolvePublicLocale,
  translateKnownPublicPhrase,
  type PublicLocale,
} from '~~/shared/utils/i18n'

const props = withDefaults(defineProps<{
  card: CardConfig
  preview?: boolean
  fullWidth?: boolean
  forcedLocale?: PublicLocale
  analytics?: DomainAnalytics
  domain?: string
}>(), {
  preview: false,
  fullWidth: false,
  forcedLocale: undefined,
})

const i18nConfig = computed(() => resolveCardI18n(props.card.i18n))
const activeLocale = ref<PublicLocale>(props.forcedLocale ?? i18nConfig.value.defaultLocale)
const showLangSwitcher = computed(() => i18nConfig.value.showLanguageSwitcher !== false)
const uiStrings = computed(() => PUBLIC_UI_STRINGS[activeLocale.value] ?? PUBLIC_UI_STRINGS['zh-CN'])

const activeOverride = computed(() => i18nConfig.value.translations?.[activeLocale.value])
const displayTitle = computed(() => activeOverride.value?.title?.trim() || props.card.title)
const displaySubtitle = computed(() => {
  const custom = activeOverride.value?.subtitle?.trim()
  if (custom) return custom
  return props.card.subtitle ? translateKnownPublicPhrase(props.card.subtitle, activeLocale.value) : ''
})
const displayBio = computed(() => activeOverride.value?.bio?.trim() || props.card.bio || '')
const displayBadge = computed(() => {
  const custom = activeOverride.value?.badge?.trim()
  if (custom) return custom
  return props.card.badge ? translateKnownPublicPhrase(props.card.badge, activeLocale.value) : ''
})
const displayFooterText = computed(() => activeOverride.value?.footerText?.trim() || props.card.footerText || '')

watch(
  () => [props.forcedLocale, i18nConfig.value.defaultLocale] as const,
  ([forced, defLocale]) => {
    if (forced) {
      activeLocale.value = forced
    }
    else if (props.preview) {
      activeLocale.value = defLocale
    }
  },
)

function handleLocaleSelect(event: Event) {
  const next = (event.target as HTMLSelectElement).value as PublicLocale
  if (!PUBLIC_LOCALES.includes(next)) return
  activeLocale.value = next
  if (import.meta.client && !props.preview) {
    try {
      localStorage.setItem('__redirector_card_locale', next)
    }
    catch {
      // ignore storage errors
    }
  }
}

const preset = computed(() => props.card.theme?.preset ?? 'minimal')
const theme = computed(() => CARD_THEMES[preset.value] ?? CARD_THEMES.minimal)
const palette = computed(() => CARD_THEME_PALETTES[preset.value] ?? CARD_THEME_PALETTES.minimal)
const isDarkPreset = computed(() => palette.value.isDark)
const buttonRadius = computed(() => BUTTON_RADIUS_CLASS[props.card.theme?.buttonStyle ?? 'rounded'] ?? 'rounded-xl')
const isCompact = computed(() => props.card.theme?.layout === 'compact')
const isSmartLink = computed(() => props.card.theme?.layout === 'smartlink' && !isJsonRenderMode.value)
const isLeftAlign = computed(() => props.card.theme?.textAlign === 'left')
const isJsonRenderMode = computed(() => props.card.renderMode === 'json-render' && Boolean(props.card.jsonSpec))
const enabledLinks = computed(() => (props.card.links ?? []).filter(l => l.enabled))

const safeAvatarUrl = computed(() => sanitizeCardImageUrl(props.card.avatarUrl))
const safeJsonHeroCoverUrl = computed(() =>
  isJsonRenderMode.value ? sanitizeCardImageUrl(extractMediaHeroCoverUrl(props.card.jsonSpec)) : null,
)
const safeBannerUrl = computed(() => sanitizeCardImageUrl(props.card.theme?.bannerImageUrl))
const backgroundType = computed(() => props.card.theme?.backgroundType ?? 'preset')
const safeBgColor = computed(() => sanitizeCardHexColor(props.card.theme?.backgroundColor))
const safeBgGradient = computed(() => sanitizeCardGradient(props.card.theme?.backgroundGradient))
const safeBgImageUrl = computed(() => sanitizeCardImageUrl(props.card.theme?.backgroundImageUrl))

const isCoverBlurMode = computed(() =>
  backgroundType.value === 'cover-blur'
  || (isSmartLink.value && backgroundType.value === 'preset' && Boolean(safeAvatarUrl.value))
  || (isJsonRenderMode.value && backgroundType.value === 'preset' && Boolean(safeJsonHeroCoverUrl.value)),
)

const effectiveBgImageUrl = computed(() => {
  if (backgroundType.value === 'image') return safeBgImageUrl.value
  if (isCoverBlurMode.value) {
    return safeJsonHeroCoverUrl.value || safeAvatarUrl.value || safeBannerUrl.value || safeBgImageUrl.value
  }
  return null
})

const hasBgImage = computed(() => Boolean(effectiveBgImageUrl.value))

const bgOverlayCss = computed(() => {
  if (isCoverBlurMode.value) {
    return isDarkPreset.value ? 'rgba(9, 9, 11, 0.56)' : 'rgba(244, 245, 249, 0.46)'
  }
  const val = props.card.theme?.backgroundOverlayOpacity ?? 35
  const alpha = Math.max(0, Math.min(90, val)) / 100
  return `rgba(0, 0, 0, ${alpha})`
})

const bgBlurPx = computed(() => {
  const val = props.card.theme?.backgroundBlur ?? 0
  if (isCoverBlurMode.value) {
    return Math.max(36, val)
  }
  return Math.max(0, Math.min(24, val))
})

const customAccent = computed(() => sanitizeCardHexColor(props.card.theme?.accentColor))

const pageStyle = computed<CSSProperties>(() => {
  const p = palette.value
  const accent = customAccent.value
  let background = p.pageBg
  if (backgroundType.value === 'solid' && safeBgColor.value) {
    background = safeBgColor.value
  }
  else if (backgroundType.value === 'gradient' && safeBgGradient.value) {
    background = safeBgGradient.value
  }

  return {
    fontFamily: CARD_FONT_STACK[props.card.theme?.fontFamily ?? 'sans'] ?? CARD_FONT_STACK.sans,
    background,
    color: p.pageText,
    '--rc-title': p.titleColor,
    '--rc-sub': p.subtitleColor,
    '--rc-bio': p.bioColor,
    '--rc-link-bg': p.linkBg,
    '--rc-link-hover': p.linkHoverBg,
    '--rc-link-text': p.linkText,
    '--rc-link-border': p.linkBorder,
    '--rc-hl-bg': accent || p.hlBg,
    '--rc-hl-hover': accent || p.hlHoverBg,
    '--rc-hl-text': accent ? '#ffffff' : p.hlText,
    '--rc-hl-border': accent || p.hlBorder,
    '--rc-hl-shadow': p.hlShadow,
    '--rc-social-bg': p.socialBg,
    '--rc-social-hover': p.socialHoverBg,
    '--rc-social-text': p.socialText,
    '--rc-social-border': p.socialBorder,
    '--rc-footer': p.footerColor,
    '--rc-badge-bg': p.badgeBg,
    '--rc-badge-text': p.badgeText,
    '--rc-badge-border': p.badgeBorder,
    '--rc-muted': p.mutedSurface,
    '--rc-avatar-bg': accent || p.avatarBg,
    '--rc-sl-divider': isDarkPreset.value ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)',
    '--rc-sl-row-hover': isDarkPreset.value ? 'rgba(255,255,255,0.04)' : 'rgba(15,23,42,0.025)',
    '--rc-sl-cta-bg': isDarkPreset.value ? 'rgba(255,255,255,0.12)' : '#e9eef5',
    '--rc-sl-cta-hover': isDarkPreset.value ? 'rgba(255,255,255,0.2)' : '#dce3ef',
    '--rc-sl-cta-text': isDarkPreset.value ? '#f4f4f5' : '#1e293b',
  } as CSSProperties
})

const bgImageLayerStyle = computed<CSSProperties | undefined>(() => {
  if (!hasBgImage.value || !effectiveBgImageUrl.value) return undefined
  const blur = bgBlurPx.value
  return {
    backgroundImage: formatCssUrlValue(effectiveBgImageUrl.value),
    backgroundSize: 'cover',
    backgroundPosition: 'center',
    filter: blur > 0 ? `blur(${blur}px)${isCoverBlurMode.value ? ' saturate(1.22)' : ''}` : undefined,
    transform: blur > 0 ? (isCoverBlurMode.value ? 'scale(1.22)' : 'scale(1.06)') : undefined,
  }
})

const patternLayerStyle = computed<CSSProperties | undefined>(() => {
  const pattern = props.card.theme?.backgroundPattern
  if (!pattern || pattern === 'none') return undefined
  const isDark = isDarkPreset.value || (hasBgImage.value && !isCoverBlurMode.value)
  return buildCardPatternCss(pattern, isDark)
})

const shellStyle = computed<CSSProperties>(() => {
  if (props.preview && !props.fullWidth) {
    return { maxWidth: isSmartLink.value ? '340px' : '360px' }
  }
  const key = props.card.theme?.cardMaxWidth ?? 'md'
  if (isSmartLink.value && key === 'md') {
    return { maxWidth: '400px' }
  }
  return { maxWidth: CARD_MAX_WIDTH_PX[key] ?? CARD_MAX_WIDTH_PX.md }
})

const surfaceStyle = computed(() => props.card.theme?.surfaceStyle ?? 'default')

const cardInlineStyle = computed<CSSProperties>(() => {
  const p = palette.value
  if (surfaceStyle.value === 'frameless') {
    return {
      background: 'transparent',
      border: 'none',
      boxShadow: 'none',
      borderRadius: '0px',
    }
  }

  const radius = isSmartLink.value && (props.card.theme?.cardRadius ?? 'lg') === 'lg'
    ? '14px'
    : (CARD_RADIUS_PX[props.card.theme?.cardRadius ?? 'lg'] ?? CARD_RADIUS_PX.lg)
  const shadowKey = props.card.theme?.shadow ?? 'md'
  const shadow = shadowKey === 'md'
    ? (isSmartLink.value ? '0 14px 36px -8px rgba(15,23,42,0.14)' : p.cardShadow)
    : (CARD_SHADOW_CSS[shadowKey] ?? p.cardShadow)

  if (surfaceStyle.value === 'solid') {
    return {
      background: isDarkPreset.value ? '#18181b' : '#ffffff',
      border: isDarkPreset.value ? '1px solid #27272a' : '1px solid rgba(228,228,231,0.95)',
      borderRadius: radius,
      boxShadow: shadow,
    }
  }
  if (surfaceStyle.value === 'glass') {
    return {
      background: isDarkPreset.value ? 'rgba(24,24,27,0.62)' : 'rgba(255,255,255,0.74)',
      border: isDarkPreset.value ? '1px solid rgba(255,255,255,0.14)' : '1px solid rgba(255,255,255,0.88)',
      backdropFilter: 'blur(20px)',
      WebkitBackdropFilter: 'blur(20px)',
      borderRadius: radius,
      boxShadow: shadow,
    }
  }
  if (surfaceStyle.value === 'outline') {
    return {
      background: 'transparent',
      border: isDarkPreset.value ? '1.5px solid rgba(255,255,255,0.24)' : '1.5px solid rgba(24,24,27,0.2)',
      borderRadius: radius,
      boxShadow: 'none',
    }
  }

  if (isSmartLink.value) {
    return {
      background: isDarkPreset.value ? 'rgba(24,24,27,0.92)' : '#ffffff',
      border: isDarkPreset.value ? '1px solid rgba(255,255,255,0.08)' : '1px solid rgba(15,23,42,0.06)',
      backdropFilter: 'blur(18px)',
      WebkitBackdropFilter: 'blur(18px)',
      borderRadius: radius,
      boxShadow: shadow,
    }
  }

  // 'default': palette curated card surface
  return {
    background: p.cardBg,
    border: `1px solid ${p.cardBorder}`,
    backdropFilter: 'blur(18px)',
    WebkitBackdropFilter: 'blur(18px)',
    borderRadius: radius,
    boxShadow: shadow,
  }
})

const bannerHeightPx = computed(() => CARD_BANNER_HEIGHT_PX[props.card.theme?.bannerHeight ?? 'md'] ?? CARD_BANNER_HEIGHT_PX.md)
const avatarRadiusPx = computed(() => CARD_AVATAR_RADIUS_PX[props.card.theme?.avatarShape ?? 'circle'] ?? CARD_AVATAR_RADIUS_PX.circle)
const smartLinkCoverRadiusPx = computed(() => {
  const shape = props.card.theme?.avatarShape
  if (shape === 'circle') return '12px'
  return CARD_AVATAR_RADIUS_PX[shape ?? 'rounded'] ?? '12px'
})

const bodyPaddingClass = computed(() => {
  if (surfaceStyle.value === 'frameless') {
    return isCompact.value ? 'px-2 py-3 sm:px-3 sm:py-4' : 'px-2 py-4 sm:px-4 sm:py-6'
  }
  return isCompact.value ? 'p-5 sm:p-6' : 'p-6 sm:p-8'
})

const BUTTON_HOVER_CLASS: Record<CardButtonHover, string> = {
  lift: 'hover:-translate-y-0.5 active:translate-y-0',
  scale: 'hover:scale-[1.015] active:scale-[0.99]',
  glow: 'hover:shadow-lg hover:brightness-105',
  none: '',
}

const linkHoverClass = computed(() => BUTTON_HOVER_CLASS[props.card.theme?.buttonHoverEffect ?? 'lift'] ?? BUTTON_HOVER_CLASS.lift)
const sanitizedCustomCss = computed(() => sanitizeCardCustomCss(props.card.theme?.customCss))

const initials = computed(() => {
  const clean = (props.card.title || 'R').trim()
  return clean.slice(0, 2).toUpperCase()
})

const accentStyle = computed(() => {
  const accent = customAccent.value
  if (!accent) return undefined
  return {
    backgroundColor: accent,
    borderColor: accent,
    color: '#ffffff',
  }
})

const avatarRingStyle = computed<CSSProperties>(() => {
  if (safeBannerUrl.value) {
    return {
      borderRadius: avatarRadiusPx.value,
      border: `4px solid ${isDarkPreset.value ? '#18181b' : '#ffffff'}`,
      boxShadow: '0 8px 20px -4px rgba(0,0,0,0.2)',
    }
  }
  return {
    borderRadius: avatarRadiusPx.value,
    border: `2px solid ${palette.value.cardBorder}`,
    boxShadow: '0 8px 22px -6px rgba(15,23,42,0.18)',
  }
})

const avatarFallbackStyle = computed<CSSProperties>(() => ({
  ...avatarRingStyle.value,
  background: 'var(--rc-avatar-bg)',
  color: '#ffffff',
}))

// Inline HTML5 Audio Preview Player (Smart Link & Standard Cover)
const safeAudioUrl = computed(() => sanitizeCardImageUrl(props.card.audioPreview?.url))
const audioEl = ref<HTMLAudioElement | null>(null)
const isAudioPlaying = ref(false)
const audioCurrentTime = ref(0)
const audioDuration = ref(0)

const audioProgressPercent = computed(() => {
  if (!audioDuration.value || !Number.isFinite(audioDuration.value)) return 0
  return Math.min(100, Math.max(0, (audioCurrentTime.value / audioDuration.value) * 100))
})

function formatAudioTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0))
  const m = Math.floor(safe / 60)
  const s = safe % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

const formattedAudioTime = computed(() => formatAudioTime(audioCurrentTime.value))

async function toggleAudioPreview() {
  const el = audioEl.value
  if (!el || !safeAudioUrl.value) return
  try {
    if (el.paused) {
      await el.play()
    }
    else {
      el.pause()
    }
  }
  catch {
    isAudioPlaying.value = false
  }
}

watch(safeAudioUrl, () => {
  isAudioPlaying.value = false
  audioCurrentTime.value = 0
  audioDuration.value = 0
  if (audioEl.value) {
    audioEl.value.pause()
    audioEl.value.currentTime = 0
  }
})

onBeforeUnmount(() => {
  audioEl.value?.pause()
})

function getSafeLinkLogo(link: CardLinkItem): string | null {
  return sanitizeCardImageUrl(link.logoUrl)
}

function getBrandLogoSvg(link: CardLinkItem, forceDark = false): string | null {
  return renderBrandLogoSvg(link.brandLogo, forceDark || isDarkPreset.value)
}

function getLinkOverride(link: CardLinkItem) {
  return activeOverride.value?.links?.[link.id]
}

function getLinkTitle(link: CardLinkItem): string {
  return getLinkOverride(link)?.title?.trim() || link.title
}

function getLinkSubtitle(link: CardLinkItem): string {
  return getLinkOverride(link)?.subtitle?.trim() || link.subtitle || ''
}

function getLinkBadge(link: CardLinkItem): string {
  return getLinkOverride(link)?.badge?.trim() || link.badge || ''
}

function getLinkActionLabel(link: CardLinkItem): string {
  const overrideCta = getLinkOverride(link)?.actionText?.trim()
  if (overrideCta) return overrideCta
  const raw = link.actionText?.trim()
    || getBrandLogoEntry(link.brandLogo)?.defaultActionText
    || findBrandIconMeta(link.icon)?.defaultActionText
    || '播放'
  return translateKnownPublicPhrase(raw, activeLocale.value)
}

function getStandardLinkActionLabel(link: CardLinkItem): string {
  const overrideCta = getLinkOverride(link)?.actionText?.trim()
  if (overrideCta) return overrideCta
  const raw = link.actionText?.trim()
  return raw ? translateKnownPublicPhrase(raw, activeLocale.value) : ''
}

function getIconBrandStyle(link: CardLinkItem): CSSProperties | undefined {
  if (link.highlight) return undefined
  const color = getBrandIconColor(link.icon, isDarkPreset.value)
  return color ? { color } : undefined
}

function isExternalUrl(url: string): boolean {
  return /^https?:\/\//i.test(url)
}

function canSendClientAnalytics(): boolean {
  return import.meta.client
    && !props.preview
    && Boolean(props.card.analytics?.enableWebAnalytics)
    && Boolean(props.analytics)
}

function resolveAnalyticsDomain(): string {
  if (props.domain) return props.domain
  if (import.meta.client) return window.location.hostname
  return ''
}

function resolveAnalyticsPath(): string {
  if (import.meta.client) return window.location.pathname || `/${props.card.slug}`
  return `/${props.card.slug}`
}

let cardPageEnteredAt = 0
let cardLeaveSent = false

function sendCardLeave() {
  if (cardLeaveSent || !canSendClientAnalytics() || !props.analytics) return
  cardLeaveSent = true
  sendClientAnalyticsBeacon(props.analytics, {
    event: 'pageleave',
    domain: resolveAnalyticsDomain(),
    path: resolveAnalyticsPath(),
    cardSlug: props.card.slug,
    durationSeconds: cardPageEnteredAt ? (Date.now() - cardPageEnteredAt) / 1000 : 0,
  })
}

function handleCardVisibilityChange() {
  if (document.visibilityState === 'hidden') {
    sendCardLeave()
  }
}

onMounted(() => {
  if (import.meta.client && !props.preview && !props.forcedLocale) {
    try {
      const saved = localStorage.getItem('__redirector_card_locale') as PublicLocale | null
      if (saved && PUBLIC_LOCALES.includes(saved)) {
        activeLocale.value = saved
      }
      else if (i18nConfig.value.autoDetect !== false) {
        const navLangs = navigator.languages?.length ? navigator.languages : [navigator.language]
        activeLocale.value = resolvePublicLocale(navLangs, i18nConfig.value.defaultLocale)
      }
    }
    catch {
      if (i18nConfig.value.autoDetect !== false) {
        activeLocale.value = resolvePublicLocale(navigator.language, i18nConfig.value.defaultLocale)
      }
    }
  }

  if (!canSendClientAnalytics() || !props.analytics) return
  cardPageEnteredAt = Date.now()
  sendClientAnalyticsBeacon(props.analytics, {
    event: 'card_view',
    domain: resolveAnalyticsDomain(),
    path: resolveAnalyticsPath(),
    cardSlug: props.card.slug,
  })
  window.addEventListener('pagehide', sendCardLeave)
  document.addEventListener('visibilitychange', handleCardVisibilityChange)
})

onBeforeUnmount(() => {
  if (!import.meta.client) return
  window.removeEventListener('pagehide', sendCardLeave)
  document.removeEventListener('visibilitychange', handleCardVisibilityChange)
})

function trackClick(url: string, title: string) {
  if (!canSendClientAnalytics() || !props.analytics) return
  sendClientAnalyticsBeacon(props.analytics, {
    event: 'card_link_click',
    domain: resolveAnalyticsDomain(),
    path: resolveAnalyticsPath(),
    cardSlug: props.card.slug,
    targetUrl: url,
    linkTitle: title,
  })
}

function handleSocialClick(event: MouseEvent, social: CardSocialItem) {
  if (props.preview) {
    event.preventDefault()
    return
  }
  const label = social.label || SOCIAL_PLATFORM_META[social.platform]?.label || social.platform
  trackClick(social.url, label)
}

function handleLinkClick(event: MouseEvent, link: CardLinkItem) {
  if (props.preview) {
    event.preventDefault()
    return
  }
  trackClick(link.url, link.title)
}

function handleJsonLinkClick(event: MouseEvent, url: string, title: string) {
  if (props.preview) {
    event.preventDefault()
    return
  }
  trackClick(url, title)
}
</script>

<template>
  <div
    class="redirector-card-page relative flex w-full flex-col items-center justify-center transition-colors duration-200"
    :class="preview ? 'min-h-[540px] overflow-hidden py-8 px-4' : 'min-h-dvh overflow-x-clip py-10 px-4 sm:py-16'"
    :style="pageStyle"
  >
    <!-- Custom CSS injection (sanitized) -->
    <component :is="'style'" v-if="sanitizedCustomCss">
      {{ sanitizedCustomCss }}
    </component>

    <!-- Background image / Cover-blur + scrim overlay -->
    <div
      v-if="hasBgImage && bgImageLayerStyle"
      class="pointer-events-none absolute inset-0 overflow-hidden"
      aria-hidden="true"
    >
      <div
        class="absolute inset-0 bg-cover bg-center"
        :style="bgImageLayerStyle"
      />
      <div
        class="absolute inset-0"
        :style="{ backgroundColor: bgOverlayCss }"
      />
    </div>

    <!-- Subtle texture / pattern overlay -->
    <div
      v-if="patternLayerStyle"
      class="pointer-events-none absolute inset-0"
      :style="patternLayerStyle"
      aria-hidden="true"
    />

    <!-- Floating Public Language Switcher -->
    <div
      v-if="showLangSwitcher"
      class="absolute right-3 top-3 z-20"
    >
      <label class="rc-lang-pill inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium shadow-xs backdrop-blur-md">
        <UIcon name="i-lucide-globe" class="size-3.5 shrink-0 opacity-75" />
        <select
          :value="activeLocale"
          :aria-label="uiStrings.language"
          class="cursor-pointer appearance-none bg-transparent pr-1 text-[11px] font-medium outline-none"
          @change="handleLocaleSelect"
        >
          <option
            v-for="loc in PUBLIC_LOCALES"
            :key="loc"
            :value="loc"
            class="bg-white text-zinc-900"
          >
            {{ PUBLIC_LOCALE_META[loc].label }}
          </option>
        </select>
      </label>
    </div>

    <!-- SMART LINK (Media Release Layout) -->
    <div
      v-if="isSmartLink"
      class="redirector-card-shell relative z-10 mx-auto flex w-full flex-col items-center"
      :style="shellStyle"
    >
      <!-- Hero Square Artwork + Built-in Audio Preview Player -->
      <div
        class="redirector-avatar relative overflow-hidden shadow-[0_18px_40px_-10px_rgba(0,0,0,0.3)]"
        :class="preview && !fullWidth ? 'size-[196px]' : 'size-[216px]'"
        :style="{ borderRadius: smartLinkCoverRadiusPx }"
      >
        <img
          v-if="safeAvatarUrl"
          :src="safeAvatarUrl"
          :alt="displayTitle"
          class="size-full object-cover"
          loading="eager"
          decoding="async"
        >
        <div
          v-else
          class="flex size-full flex-col items-center justify-center gap-2 text-white"
          style="background: var(--rc-avatar-bg)"
        >
          <UIcon name="i-lucide-disc-3" class="size-12 opacity-90" />
          <span class="text-lg font-bold tracking-tight">{{ initials }}</span>
        </div>

        <!-- Audio Preview Overlay -->
        <template v-if="safeAudioUrl">
          <audio
            ref="audioEl"
            :src="safeAudioUrl"
            preload="metadata"
            @timeupdate="audioCurrentTime = audioEl?.currentTime || 0"
            @loadedmetadata="audioDuration = audioEl?.duration || 0"
            @play="isAudioPlaying = true"
            @pause="isAudioPlaying = false"
            @ended="isAudioPlaying = false; audioCurrentTime = 0"
          />

          <!-- Top Progress Bar -->
          <div class="absolute inset-x-0 top-0 h-[2.5px] bg-white/15">
            <div
              class="h-full transition-[width] duration-150"
              :style="{
                width: `${audioProgressPercent}%`,
                backgroundColor: customAccent || '#ffffff',
              }"
            />
          </div>

          <!-- Top Track Badge & Timer -->
          <div class="pointer-events-none absolute inset-x-2.5 top-2.5 flex items-start justify-between gap-2">
            <div
              v-if="card.audioPreview?.artist || card.audioPreview?.title"
              class="max-w-[66%] rounded-lg border border-white/12 bg-black/50 px-2.5 py-1 text-left text-white backdrop-blur-md"
            >
              <p v-if="card.audioPreview?.artist" class="truncate text-[10px] font-medium opacity-85 leading-tight">
                {{ card.audioPreview.artist }}
              </p>
              <p v-if="card.audioPreview?.title" class="truncate text-[11px] font-semibold leading-tight mt-0.5">
                {{ card.audioPreview.title }}
              </p>
            </div>
            <span v-else />
            <span class="rounded-full border border-white/12 bg-black/50 px-2 py-0.5 font-mono text-[10px] font-medium text-white backdrop-blur-md">
              {{ formattedAudioTime }}
            </span>
          </div>

          <!-- Center Play / Pause Button -->
          <button
            type="button"
            :aria-label="isAudioPlaying ? uiStrings.pausePreview : uiStrings.playPreview"
            class="absolute left-1/2 top-1/2 flex size-12 -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-white/25 text-white backdrop-blur-md transition-all duration-200 hover:scale-[1.07] hover:border-white/40 active:scale-95"
            :class="isAudioPlaying ? 'bg-zinc-950/42 hover:bg-zinc-950/65' : 'bg-zinc-950/55 hover:bg-zinc-950/72'"
            style="box-shadow: 0 10px 26px -4px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.22)"
            @click="toggleAudioPreview"
          >
            <svg
              v-if="isAudioPlaying"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="currentColor"
              aria-hidden="true"
            >
              <rect x="6.5" y="5" width="4" height="14" rx="1.4" />
              <rect x="13.5" y="5" width="4" height="14" rx="1.4" />
            </svg>
            <svg
              v-else
              width="19"
              height="19"
              viewBox="0 0 24 24"
              fill="currentColor"
              aria-hidden="true"
            >
              <path d="M6.5 6.3C6.5 4.95 7.98 4.12 9.13 4.82L18.88 10.52C20.01 11.18 20.01 12.82 18.88 13.48L9.13 19.18C7.98 19.88 6.5 19.05 6.5 17.7Z" />
            </svg>
          </button>
        </template>
      </div>

      <!-- Floating Editorial Title & Subtitle (Above the Service List) -->
      <header
        class="mt-4 flex w-full flex-col px-2"
        :class="isLeftAlign ? 'items-start text-left' : 'items-center text-center'"
      >
        <span
          v-if="displayBadge"
          class="rc-badge mb-1.5 inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
        >
          {{ displayBadge }}
        </span>

        <h1 class="redirector-title whitespace-pre-line text-[20px] font-extrabold leading-snug tracking-tight">
          {{ displayTitle || '未命名发行页' }}
        </h1>

        <p
          v-if="displaySubtitle"
          class="redirector-subtitle mt-1 text-[13px] font-medium opacity-80"
        >
          {{ displaySubtitle }}
        </p>

        <p
          v-if="displayBio"
          class="redirector-bio mt-2 text-xs leading-relaxed whitespace-pre-line opacity-80"
        >
          {{ displayBio }}
        </p>

        <!-- Optional Compact Social Row -->
        <div
          v-if="card.socials && card.socials.length > 0"
          class="mt-3 flex flex-wrap items-center gap-2"
          :class="isLeftAlign ? 'justify-start' : 'justify-center'"
        >
          <a
            v-for="(social, idx) in card.socials"
            :key="`${social.platform}-${idx}`"
            :href="preview ? undefined : social.url"
            :target="preview || !isExternalUrl(social.url) ? undefined : '_blank'"
            :rel="isExternalUrl(social.url) ? 'noopener noreferrer' : undefined"
            :aria-label="social.label || SOCIAL_PLATFORM_META[social.platform]?.label || social.platform"
            :title="social.label || SOCIAL_PLATFORM_META[social.platform]?.label || social.platform"
            class="redirector-social rc-social-btn inline-flex size-8 items-center justify-center rounded-full transition-all duration-150 hover:scale-105"
            :class="preview ? 'cursor-default' : 'cursor-pointer'"
            @click="handleSocialClick($event, social)"
          >
            <UIcon
              :name="SOCIAL_PLATFORM_META[social.platform]?.icon || 'i-lucide-globe'"
              class="size-3.5"
            />
          </a>
        </div>
      </header>

      <!-- Unified Service List Card (Clean Divider Style) -->
      <main
        class="redirector-card mt-5 w-full overflow-hidden transition-all"
        :style="cardInlineStyle"
      >
        <div
          v-if="safeBannerUrl"
          class="redirector-banner relative w-full overflow-hidden"
          :style="{ height: bannerHeightPx }"
        >
          <img
            :src="safeBannerUrl"
            :alt="displayTitle || 'Banner'"
            class="size-full object-cover"
            loading="eager"
            decoding="async"
          >
        </div>

        <nav
          v-if="enabledLinks.length > 0"
          aria-label="Music & Media Services"
          class="rc-sl-list flex flex-col"
        >
          <a
            v-for="link in enabledLinks"
            :key="link.id"
            :href="preview ? undefined : link.url"
            :target="preview || !isExternalUrl(link.url) ? undefined : '_blank'"
            :rel="isExternalUrl(link.url) ? 'noopener noreferrer' : undefined"
            class="redirector-link rc-sl-row group flex items-center justify-between gap-3 px-4 py-3.5 transition-colors duration-150"
            :class="preview ? 'cursor-default' : 'cursor-pointer'"
            @click="handleLinkClick($event, link)"
          >
            <span class="flex min-w-0 flex-1 items-center gap-3">
              <template v-if="getSafeLinkLogo(link)">
                <img
                  :src="getSafeLinkLogo(link)!"
                  :alt="getLinkTitle(link)"
                  class="h-7 max-w-[155px] shrink-0 object-contain"
                  loading="lazy"
                  decoding="async"
                >
                <span
                  v-if="getLinkBadge(link)"
                  class="rc-badge shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold"
                >
                  {{ getLinkBadge(link) }}
                </span>
              </template>
              <template v-else-if="getBrandLogoSvg(link)">
                <span class="flex min-w-0 flex-col items-start">
                  <span
                    class="rc-brand-wordmark inline-flex h-7 max-w-[175px] shrink-0 items-center"
                    v-html="getBrandLogoSvg(link)"
                  />
                  <span
                    v-if="getLinkSubtitle(link)"
                    class="mt-0.5 block max-w-full truncate text-[11px] opacity-65"
                  >
                    {{ getLinkSubtitle(link) }}
                  </span>
                </span>
                <span
                  v-if="getLinkBadge(link)"
                  class="rc-badge shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold"
                >
                  {{ getLinkBadge(link) }}
                </span>
              </template>
              <template v-else>
                <span
                  class="flex size-8 shrink-0 items-center justify-center"
                  :style="getIconBrandStyle(link)"
                >
                  <UIcon
                    :name="link.icon || 'i-lucide-music'"
                    class="size-6"
                  />
                </span>
                <span class="min-w-0 flex-1 text-left">
                  <span class="flex items-center gap-1.5">
                    <span class="truncate text-[15px] font-bold tracking-tight">
                      {{ getLinkTitle(link) }}
                    </span>
                    <span
                      v-if="getLinkBadge(link)"
                      class="rc-badge shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold"
                    >
                      {{ getLinkBadge(link) }}
                    </span>
                  </span>
                  <span
                    v-if="getLinkSubtitle(link)"
                    class="block truncate text-[11px] opacity-65"
                  >
                    {{ getLinkSubtitle(link) }}
                  </span>
                </span>
              </template>
            </span>

            <span
              class="rc-sl-cta shrink-0 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-all duration-150"
              :class="[
                link.highlight ? 'is-highlight' : '',
                props.card.theme?.buttonStyle === 'pill' ? '!rounded-full' : props.card.theme?.buttonStyle === 'sharp' ? '!rounded-[4px]' : '',
              ]"
            >
              {{ getLinkActionLabel(link) }}
            </span>
          </a>
        </nav>

        <div
          v-else-if="preview"
          class="p-6 text-center text-xs opacity-60"
        >
          在「链接列表」中添加 Spotify、Apple Music 等服务后，这里将展示清爽的发行列表
        </div>
      </main>

      <!-- Floating Compact Legal / Copyright Footer -->
      <footer
        v-if="displayFooterText"
        class="redirector-footer mt-5 max-w-[92%] whitespace-pre-line text-center text-[11px] leading-relaxed"
      >
        {{ displayFooterText }}
      </footer>
    </div>

    <!-- STANDARD / JSON-RENDER CARD LAYOUT -->
    <div
      v-else
      class="redirector-card-shell relative z-10 mx-auto w-full"
      :style="shellStyle"
    >
      <main
        class="redirector-card w-full overflow-hidden transition-all"
        :style="cardInlineStyle"
      >
        <!-- Optional Top Banner Cover -->
        <div
          v-if="safeBannerUrl"
          class="redirector-banner relative w-full overflow-hidden"
          :class="surfaceStyle === 'frameless' ? 'rounded-2xl mb-2' : ''"
          :style="{ height: bannerHeightPx }"
        >
          <img
            :src="safeBannerUrl"
            :alt="card.title || 'Banner'"
            class="size-full object-cover"
            loading="eager"
            decoding="async"
          >
        </div>

        <div :class="bodyPaddingClass">
          <CardJsonRenderer
            v-if="isJsonRenderMode && card.jsonSpec"
            :spec="card.jsonSpec"
            :theme="theme"
            :is-dark="isDarkPreset"
            :locale="activeLocale"
            :i18n-override="activeOverride"
            :button-radius="buttonRadius"
            :is-compact="isCompact"
            :accent-color="card.theme?.accentColor"
            :accent-style="accentStyle"
            :preview="preview"
            :on-link-click="handleJsonLinkClick"
          />

          <template v-else>
            <!-- Header / Profile -->
            <header
              class="flex flex-col"
              :class="[
                isLeftAlign ? 'items-start text-left' : 'items-center text-center',
                isCompact ? 'gap-2.5' : 'gap-3.5',
              ]"
            >
              <div
                class="relative"
                :class="safeBannerUrl ? '-mt-12 sm:-mt-14' : ''"
              >
                <img
                  v-if="safeAvatarUrl"
                  :src="safeAvatarUrl"
                  :alt="displayTitle"
                  class="redirector-avatar object-cover"
                  :class="isCompact ? 'size-16' : 'size-20'"
                  :style="avatarRingStyle"
                  loading="eager"
                  decoding="async"
                >
                <div
                  v-else
                  class="redirector-avatar flex items-center justify-center font-bold tracking-tight"
                  :class="isCompact ? 'size-16 text-lg' : 'size-20 text-2xl'"
                  :style="avatarFallbackStyle"
                >
                  {{ initials }}
                </div>
              </div>

              <div class="space-y-1">
                <div
                  class="flex flex-wrap items-center gap-2"
                  :class="isLeftAlign ? 'justify-start' : 'justify-center'"
                >
                  <h1
                    class="redirector-title whitespace-pre-line font-bold tracking-tight"
                    :class="isCompact ? 'text-xl' : 'text-[22px] leading-tight'"
                  >
                    {{ displayTitle || '未命名卡片' }}
                  </h1>
                  <span
                    v-if="displayBadge"
                    class="rc-badge inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold"
                  >
                    {{ displayBadge }}
                  </span>
                </div>

                <p
                  v-if="displaySubtitle"
                  class="redirector-subtitle text-sm font-medium"
                >
                  {{ displaySubtitle }}
                </p>
              </div>

              <p
                v-if="displayBio"
                class="redirector-bio text-sm leading-relaxed whitespace-pre-line"
                :class="isLeftAlign ? 'max-w-none' : 'max-w-sm'"
              >
                {{ displayBio }}
              </p>

              <!-- Social Icon Bar -->
              <div
                v-if="card.socials && card.socials.length > 0"
                class="flex flex-wrap items-center gap-2 pt-1"
                :class="isLeftAlign ? 'justify-start' : 'justify-center'"
              >
                <a
                  v-for="(social, idx) in card.socials"
                  :key="`${social.platform}-${idx}`"
                  :href="preview ? undefined : social.url"
                  :target="preview || !isExternalUrl(social.url) ? undefined : '_blank'"
                  :rel="isExternalUrl(social.url) ? 'noopener noreferrer' : undefined"
                  :aria-label="social.label || SOCIAL_PLATFORM_META[social.platform]?.label || social.platform"
                  :title="social.label || SOCIAL_PLATFORM_META[social.platform]?.label || social.platform"
                  class="redirector-social rc-social-btn inline-flex size-9 items-center justify-center rounded-full transition-all duration-150 hover:scale-105 active:scale-95"
                  :class="preview ? 'cursor-default' : 'cursor-pointer'"
                  @click="handleSocialClick($event, social)"
                >
                  <UIcon
                    :name="SOCIAL_PLATFORM_META[social.platform]?.icon || 'i-lucide-globe'"
                    class="size-4"
                  />
                </a>
              </div>
            </header>

            <!-- Links List -->
            <nav
              v-if="enabledLinks.length > 0"
              aria-label="Links"
              class="flex flex-col"
              :class="isCompact ? 'mt-5 gap-2.5' : 'mt-6 gap-3'"
            >
              <a
                v-for="link in enabledLinks"
                :key="link.id"
                :href="preview ? undefined : link.url"
                :target="preview || !isExternalUrl(link.url) ? undefined : '_blank'"
                :rel="isExternalUrl(link.url) ? 'noopener noreferrer' : undefined"
                class="redirector-link rc-link-btn group relative flex items-center gap-3.5 px-4 transition-all duration-150"
                :class="[
                  buttonRadius,
                  linkHoverClass,
                  isCompact ? 'py-3' : 'py-3.5',
                  link.highlight ? 'is-highlight' : '',
                  preview ? 'cursor-default' : 'cursor-pointer',
                ]"
                @click="handleLinkClick($event, link)"
              >
                <template v-if="!getSafeLinkLogo(link) && getBrandLogoSvg(link, link.highlight)">
                  <span class="min-w-0 flex-1 text-left">
                    <span class="flex items-center gap-2">
                      <span
                        class="rc-brand-wordmark inline-flex h-6 max-w-[175px] shrink-0 items-center"
                        v-html="getBrandLogoSvg(link, link.highlight)"
                      />
                      <span
                        v-if="getLinkBadge(link)"
                        class="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide"
                        :class="link.highlight ? 'bg-white/20 text-white' : 'rc-badge'"
                      >
                        {{ getLinkBadge(link) }}
                      </span>
                    </span>
                    <span
                      v-if="getLinkSubtitle(link)"
                      class="mt-0.5 block truncate text-xs opacity-75"
                    >
                      {{ getLinkSubtitle(link) }}
                    </span>
                  </span>
                </template>
                <template v-else>
                  <span
                    class="rc-link-icon flex size-9 shrink-0 items-center justify-center rounded-lg"
                    :style="getIconBrandStyle(link)"
                  >
                    <img
                      v-if="getSafeLinkLogo(link)"
                      :src="getSafeLinkLogo(link)!"
                      :alt="getLinkTitle(link)"
                      class="size-5 object-contain"
                    >
                    <UIcon
                      v-else
                      :name="link.icon || 'i-lucide-arrow-up-right'"
                      class="size-4.5"
                    />
                  </span>

                  <span class="min-w-0 flex-1 text-left">
                    <span class="flex items-center gap-2">
                      <span class="truncate text-sm font-semibold leading-snug">
                        {{ getLinkTitle(link) }}
                      </span>
                      <span
                        v-if="getLinkBadge(link)"
                        class="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide"
                        :class="link.highlight ? 'bg-white/20 text-white' : 'rc-badge'"
                      >
                        {{ getLinkBadge(link) }}
                      </span>
                    </span>
                    <span
                      v-if="getLinkSubtitle(link)"
                      class="mt-0.5 block truncate text-xs opacity-75"
                    >
                      {{ getLinkSubtitle(link) }}
                    </span>
                  </span>
                </template>

                <span
                  v-if="getStandardLinkActionLabel(link)"
                  class="shrink-0 rounded-md px-2.5 py-1 text-xs font-semibold"
                  :class="link.highlight ? 'bg-white/20 text-white' : 'rc-sl-cta'"
                >
                  {{ getStandardLinkActionLabel(link) }}
                </span>
                <UIcon
                  v-else
                  name="i-lucide-chevron-right"
                  class="size-4 shrink-0 opacity-60 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:opacity-100"
                />
              </a>
            </nav>

            <div
              v-else-if="preview"
              class="mt-6 rounded-xl border border-dashed border-current/20 p-6 text-center text-xs opacity-60"
            >
              在左侧添加链接后，这里会实时预览效果
            </div>

            <!-- Footer -->
            <footer
              v-if="displayFooterText"
              class="redirector-footer mt-7 whitespace-pre-line text-center text-xs"
            >
              {{ displayFooterText }}
            </footer>
          </template>
        </div>
      </main>
    </div>
  </div>
</template>

<style scoped>
.redirector-title {
  color: var(--rc-title);
}

.redirector-subtitle {
  color: var(--rc-sub);
}

.redirector-bio {
  color: var(--rc-bio);
}

.redirector-footer {
  color: var(--rc-footer);
}

.rc-badge {
  background: var(--rc-badge-bg);
  color: var(--rc-badge-text);
  border: 1px solid var(--rc-badge-border);
}

.rc-lang-pill {
  background: var(--rc-social-bg);
  color: var(--rc-title);
  border: 1px solid var(--rc-social-border);
}

.rc-social-btn {
  background: var(--rc-social-bg);
  color: var(--rc-social-text);
  border: 1px solid var(--rc-social-border);
}

.rc-social-btn:hover {
  background: var(--rc-social-hover);
}

.rc-link-btn {
  background: var(--rc-link-bg);
  color: var(--rc-link-text);
  border: 1px solid var(--rc-link-border);
}

.rc-link-btn:hover {
  background: var(--rc-link-hover);
}

.rc-link-btn .rc-link-icon {
  background: var(--rc-muted);
}

.rc-link-btn.is-highlight {
  background: var(--rc-hl-bg);
  color: var(--rc-hl-text);
  border: 1px solid var(--rc-hl-border);
  box-shadow: var(--rc-hl-shadow);
}

.rc-link-btn.is-highlight:hover {
  background: var(--rc-hl-hover);
}

.rc-link-btn.is-highlight .rc-link-icon {
  background: rgba(255, 255, 255, 0.18);
}

.rc-sl-row {
  color: var(--rc-title);
}

.rc-sl-row + .rc-sl-row {
  border-top: 1px solid var(--rc-sl-divider);
}

.rc-sl-row:hover {
  background: var(--rc-sl-row-hover);
}

.rc-sl-cta {
  background: var(--rc-sl-cta-bg);
  color: var(--rc-sl-cta-text);
}

.rc-sl-row:hover .rc-sl-cta:not(.is-highlight) {
  background: var(--rc-sl-cta-hover);
}

.rc-sl-cta.is-highlight {
  background: var(--rc-hl-bg);
  color: var(--rc-hl-text);
}

.rc-brand-wordmark :deep(svg) {
  display: block;
  max-width: 100%;
  max-height: 100%;
  width: auto;
}
</style>



