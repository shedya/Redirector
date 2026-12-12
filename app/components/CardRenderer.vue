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
  DARK_THEME_PRESETS,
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
const isDarkPreset = computed(() => DARK_THEME_PRESETS.has(preset.value))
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

const pageStyle = computed<CSSProperties>(() => {
  const style: CSSProperties = {
    fontFamily: CARD_FONT_STACK[props.card.theme?.fontFamily ?? 'sans'] ?? CARD_FONT_STACK.sans,
  }
  if (backgroundType.value === 'solid' && safeBgColor.value) {
    style.background = safeBgColor.value
    style.backgroundImage = 'none'
  }
  else if (backgroundType.value === 'gradient' && safeBgGradient.value) {
    style.backgroundImage = safeBgGradient.value
  }
  return style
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
    return { maxWidth: '384px' }
  }
  const key = props.card.theme?.cardMaxWidth ?? 'md'
  return { maxWidth: CARD_MAX_WIDTH_PX[key] ?? CARD_MAX_WIDTH_PX.md }
})

const surfaceStyle = computed(() => props.card.theme?.surfaceStyle ?? 'default')

const cardSurfaceClass = computed(() => {
  switch (surfaceStyle.value) {
    case 'solid':
      return isDarkPreset.value
        ? 'bg-zinc-900 border border-zinc-800'
        : 'bg-white border border-zinc-200/90'
    case 'glass':
      return isDarkPreset.value
        ? 'bg-zinc-900/60 backdrop-blur-xl border border-white/15'
        : 'bg-white/68 backdrop-blur-xl border border-white/80'
    case 'outline':
      return isDarkPreset.value
        ? 'bg-transparent border-[1.5px] border-white/25'
        : 'bg-transparent border-[1.5px] border-zinc-900/20'
    case 'frameless':
      return 'bg-transparent border-0 shadow-none'
    case 'default':
    default:
      return theme.value.cardClass
  }
})

const cardInlineStyle = computed<CSSProperties>(() => {
  if (surfaceStyle.value === 'frameless') {
    return { boxShadow: 'none' }
  }
  const radius = CARD_RADIUS_PX[props.card.theme?.cardRadius ?? 'lg'] ?? CARD_RADIUS_PX.lg
  const shadow = CARD_SHADOW_CSS[props.card.theme?.shadow ?? 'md'] ?? CARD_SHADOW_CSS.md
  return {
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
  const accent = sanitizeCardHexColor(props.card.theme?.accentColor)
  if (!accent) return undefined
  return {
    backgroundColor: accent,
    borderColor: accent,
    color: '#ffffff',
  }
})

const avatarFallbackStyle = computed<CSSProperties>(() => {
  const accent = sanitizeCardHexColor(props.card.theme?.accentColor)
  return {
    borderRadius: avatarRadiusPx.value,
    ...(accent ? { backgroundColor: accent, color: '#ffffff' } : {}),
  }
})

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
    class="redirector-card-page relative w-full transition-colors duration-200"
    :class="[
      theme.pageClass,
      preview ? 'min-h-full overflow-hidden py-6 px-4' : 'min-h-dvh overflow-x-clip py-10 px-4 sm:py-16 flex flex-col items-center justify-center',
    ]"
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
        :class="cardSurfaceClass"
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
                  class="redirector-avatar object-cover ring-2"
                  :class="[
                    isCompact ? 'size-16' : 'size-20',
                    safeBannerUrl ? (isDarkPreset ? 'ring-zinc-900 ring-4' : 'ring-white ring-4') : 'ring-black/5 dark:ring-white/15',
                  ]"
                  :style="{ borderRadius: avatarRadiusPx }"
                  loading="eager"
                  decoding="async"
                >
                <div
                  v-else
                  class="redirector-avatar flex items-center justify-center font-semibold tracking-tight ring-2"
                  :class="[
                    isCompact ? 'size-16 text-lg' : 'size-20 text-xl',
                    safeBannerUrl ? (isDarkPreset ? 'ring-zinc-900 ring-4' : 'ring-white ring-4') : 'ring-black/5',
                    theme.socialClass,
                  ]"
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
                    :class="[isCompact ? 'text-xl' : 'text-2xl', theme.titleClass]"
                  >
                    {{ card.title || '未命名卡片' }}
                  </h1>
                  <span
                    v-if="card.badge"
                    class="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium"
                    :class="theme.badgeClass"
                  >
                    {{ card.badge }}
                  </span>
                </div>

                <p
                  v-if="card.subtitle"
                  class="redirector-subtitle text-sm font-medium"
                  :class="theme.subtitleClass"
                >
                  {{ card.subtitle }}
                </p>
              </div>

              <p
                v-if="card.bio"
                class="redirector-bio text-sm leading-relaxed whitespace-pre-line"
                :class="[isLeftAlign ? 'max-w-none' : 'max-w-sm', theme.bioClass]"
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
                  class="redirector-social inline-flex size-9 items-center justify-center rounded-full transition-transform duration-150 hover:scale-105 active:scale-95"
                  :class="[theme.socialClass, preview ? 'cursor-default' : 'cursor-pointer']"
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
              :class="isCompact ? 'mt-5 gap-2.5' : 'mt-7 gap-3'"
            >
              <a
                v-for="link in enabledLinks"
                :key="link.id"
                :href="preview ? undefined : link.url"
                :target="preview || !isExternalUrl(link.url) ? undefined : '_blank'"
                :rel="isExternalUrl(link.url) ? 'noopener noreferrer' : undefined"
                class="redirector-link group relative flex items-center gap-3.5 px-4 transition-all duration-150"
                :class="[
                  buttonRadius,
                  linkHoverClass,
                  isCompact ? 'py-3' : 'py-3.5',
                  link.highlight ? theme.linkHighlightClass : theme.linkClass,
                  preview ? 'cursor-default' : 'cursor-pointer',
                ]"
                :style="link.highlight && accentStyle ? accentStyle : undefined"
                @click="handleLinkClick($event, link)"
              >
                <span class="flex size-9 shrink-0 items-center justify-center rounded-lg bg-black/5 dark:bg-white/10">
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
                      :class="link.highlight ? 'bg-white/20 text-white' : theme.badgeClass"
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
                  class="size-4 shrink-0 opacity-50 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:opacity-90"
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
              :class="theme.footerClass"
            >
              {{ card.footerText }}
            </footer>
          </template>
        </div>
      </main>
    </div>
  </div>
</template>

