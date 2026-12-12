<script setup lang="ts">
import type { CSSProperties } from 'vue'
import {
  sanitizeCardCustomCss,
  type CardButtonHover,
  type CardConfig,
  type CardLinkItem,
  type CardSocialItem,
} from '~~/shared/schemas/card'
import type { DomainAnalytics } from '~~/shared/schemas/domain'
import { sendClientAnalyticsBeacon } from '~~/shared/utils/analytics'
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

const props = withDefaults(defineProps<{
  card: CardConfig
  preview?: boolean
  fullWidth?: boolean
  analytics?: DomainAnalytics
  domain?: string
}>(), {
  preview: false,
  fullWidth: false,
})

const preset = computed(() => props.card.theme?.preset ?? 'minimal')
const theme = computed(() => CARD_THEMES[preset.value] ?? CARD_THEMES.minimal)
const palette = computed(() => CARD_THEME_PALETTES[preset.value] ?? CARD_THEME_PALETTES.minimal)
const isDarkPreset = computed(() => palette.value.isDark)
const buttonRadius = computed(() => BUTTON_RADIUS_CLASS[props.card.theme?.buttonStyle ?? 'rounded'] ?? 'rounded-xl')
const isCompact = computed(() => props.card.theme?.layout === 'compact')
const isLeftAlign = computed(() => props.card.theme?.textAlign === 'left')
const isJsonRenderMode = computed(() => props.card.renderMode === 'json-render' && Boolean(props.card.jsonSpec))
const enabledLinks = computed(() => (props.card.links ?? []).filter(l => l.enabled))

const backgroundType = computed(() => props.card.theme?.backgroundType ?? 'preset')
const safeBgColor = computed(() => sanitizeCardHexColor(props.card.theme?.backgroundColor))
const safeBgGradient = computed(() => sanitizeCardGradient(props.card.theme?.backgroundGradient))
const safeBgImageUrl = computed(() => sanitizeCardImageUrl(props.card.theme?.backgroundImageUrl))
const hasBgImage = computed(() => backgroundType.value === 'image' && Boolean(safeBgImageUrl.value))
const bgOverlayOpacity = computed(() => {
  const val = props.card.theme?.backgroundOverlayOpacity ?? 35
  return Math.max(0, Math.min(90, val)) / 100
})
const bgBlurPx = computed(() => {
  const val = props.card.theme?.backgroundBlur ?? 0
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
  } as CSSProperties
})

const bgImageLayerStyle = computed<CSSProperties | undefined>(() => {
  if (!hasBgImage.value || !safeBgImageUrl.value) return undefined
  const blur = bgBlurPx.value
  return {
    backgroundImage: formatCssUrlValue(safeBgImageUrl.value),
    backgroundSize: 'cover',
    backgroundPosition: 'center',
    filter: blur > 0 ? `blur(${blur}px)` : undefined,
    transform: blur > 0 ? 'scale(1.06)' : undefined,
  }
})

const patternLayerStyle = computed<CSSProperties | undefined>(() => {
  const pattern = props.card.theme?.backgroundPattern
  if (!pattern || pattern === 'none') return undefined
  const isDark = isDarkPreset.value || hasBgImage.value
  return buildCardPatternCss(pattern, isDark)
})

const shellStyle = computed<CSSProperties>(() => {
  if (props.preview && !props.fullWidth) {
    return { maxWidth: '360px' }
  }
  const key = props.card.theme?.cardMaxWidth ?? 'md'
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

  const radius = CARD_RADIUS_PX[props.card.theme?.cardRadius ?? 'lg'] ?? CARD_RADIUS_PX.lg
  const shadowKey = props.card.theme?.shadow ?? 'md'
  const shadow = shadowKey === 'md'
    ? p.cardShadow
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
      background: isDarkPreset.value ? 'rgba(24,24,27,0.62)' : 'rgba(255,255,255,0.7)',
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

const safeBannerUrl = computed(() => sanitizeCardImageUrl(props.card.theme?.bannerImageUrl))
const bannerHeightPx = computed(() => CARD_BANNER_HEIGHT_PX[props.card.theme?.bannerHeight ?? 'md'] ?? CARD_BANNER_HEIGHT_PX.md)
const avatarRadiusPx = computed(() => CARD_AVATAR_RADIUS_PX[props.card.theme?.avatarShape ?? 'circle'] ?? CARD_AVATAR_RADIUS_PX.circle)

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

onMounted(() => {
  if (!canSendClientAnalytics() || !props.analytics) return
  sendClientAnalyticsBeacon(props.analytics, {
    event: 'card_view',
    domain: resolveAnalyticsDomain(),
    path: resolveAnalyticsPath(),
  })
})

function trackClick(url: string, title: string) {
  if (!canSendClientAnalytics() || !props.analytics) return
  sendClientAnalyticsBeacon(props.analytics, {
    event: 'card_link_click',
    domain: resolveAnalyticsDomain(),
    path: resolveAnalyticsPath(),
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

    <!-- Background image + blur + dark scrim overlay -->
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
        :style="{ backgroundColor: `rgba(0, 0, 0, ${bgOverlayOpacity})` }"
      />
    </div>

    <!-- Subtle texture / pattern overlay -->
    <div
      v-if="patternLayerStyle"
      class="pointer-events-none absolute inset-0"
      :style="patternLayerStyle"
      aria-hidden="true"
    />

    <div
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
                  v-if="card.avatarUrl"
                  :src="card.avatarUrl"
                  :alt="card.title"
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
                    class="redirector-title font-bold tracking-tight"
                    :class="isCompact ? 'text-xl' : 'text-[22px] leading-tight'"
                  >
                    {{ card.title || '未命名卡片' }}
                  </h1>
                  <span
                    v-if="card.badge"
                    class="rc-badge inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold"
                  >
                    {{ card.badge }}
                  </span>
                </div>

                <p
                  v-if="card.subtitle"
                  class="redirector-subtitle text-sm font-medium"
                >
                  {{ card.subtitle }}
                </p>
              </div>

              <p
                v-if="card.bio"
                class="redirector-bio text-sm leading-relaxed whitespace-pre-line"
                :class="isLeftAlign ? 'max-w-none' : 'max-w-sm'"
              >
                {{ card.bio }}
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
                <span class="rc-link-icon flex size-9 shrink-0 items-center justify-center rounded-lg">
                  <UIcon
                    :name="link.icon || 'i-lucide-arrow-up-right'"
                    class="size-4.5"
                  />
                </span>

                <span class="min-w-0 flex-1 text-left">
                  <span class="flex items-center gap-2">
                    <span class="truncate text-sm font-semibold leading-snug">
                      {{ link.title }}
                    </span>
                    <span
                      v-if="link.badge"
                      class="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide"
                      :class="link.highlight ? 'bg-white/20 text-white' : 'rc-badge'"
                    >
                      {{ link.badge }}
                    </span>
                  </span>
                  <span
                    v-if="link.subtitle"
                    class="mt-0.5 block truncate text-xs opacity-75"
                  >
                    {{ link.subtitle }}
                  </span>
                </span>

                <UIcon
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
              v-if="card.footerText"
              class="redirector-footer mt-7 text-center text-xs"
            >
              {{ card.footerText }}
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
</style>


