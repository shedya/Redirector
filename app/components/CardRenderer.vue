<script setup lang="ts">
import type { CardConfig, CardLinkItem, CardSocialItem } from '~~/shared/schemas/card'
import type { DomainAnalytics } from '~~/shared/schemas/domain'
import { sendClientAnalyticsBeacon } from '~~/shared/utils/analytics'
import {
  BUTTON_RADIUS_CLASS,
  CARD_THEMES,
  SOCIAL_PLATFORM_META,
} from '~~/shared/utils/card-themes'

const props = withDefaults(defineProps<{
  card: CardConfig
  preview?: boolean
  analytics?: DomainAnalytics
  domain?: string
}>(), {
  preview: false,
})

const theme = computed(() => CARD_THEMES[props.card.theme?.preset ?? 'minimal'] ?? CARD_THEMES.minimal)
const buttonRadius = computed(() => BUTTON_RADIUS_CLASS[props.card.theme?.buttonStyle ?? 'rounded'] ?? 'rounded-xl')
const isCompact = computed(() => props.card.theme?.layout === 'compact')
const enabledLinks = computed(() => (props.card.links ?? []).filter(l => l.enabled))

const initials = computed(() => {
  const clean = (props.card.title || 'R').trim()
  return clean.slice(0, 2).toUpperCase()
})

const accentStyle = computed(() => {
  const accent = props.card.theme?.accentColor
  if (!accent) return undefined
  return {
    backgroundColor: accent,
    borderColor: accent,
    color: '#ffffff',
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

function handleSocialClick(event: MouseEvent, social: CardSocialItem) {
  if (props.preview) {
    event.preventDefault()
    return
  }
  if (!canSendClientAnalytics() || !props.analytics) return
  const label = social.label || SOCIAL_PLATFORM_META[social.platform]?.label || social.platform
  sendClientAnalyticsBeacon(props.analytics, {
    event: 'card_link_click',
    domain: resolveAnalyticsDomain(),
    path: resolveAnalyticsPath(),
    targetUrl: social.url,
    linkTitle: label,
  })
}

function handleLinkClick(event: MouseEvent, link: CardLinkItem) {
  if (props.preview) {
    event.preventDefault()
    return
  }
  if (!canSendClientAnalytics() || !props.analytics) return
  sendClientAnalyticsBeacon(props.analytics, {
    event: 'card_link_click',
    domain: resolveAnalyticsDomain(),
    path: resolveAnalyticsPath(),
    targetUrl: link.url,
    linkTitle: link.title,
  })
}

if (!props.preview) {
  const getCardLinksTool = defineAgentTool({
    name: 'get_card_links',
    description: 'Read the profile, social accounts, and featured links on this bio-link card page. Use when the user asks for links, handles, or contact details from this page.',
    annotations: {
      readOnlyHint: true,
      untrustedContentHint: true,
    },
    execute() {
      return {
        slug: props.card.slug,
        title: props.card.title,
        subtitle: props.card.subtitle || undefined,
        bio: props.card.bio || undefined,
        badge: props.card.badge || undefined,
        socials: (props.card.socials ?? []).slice(0, 12).map(s => ({
          platform: s.platform,
          label: s.label || SOCIAL_PLATFORM_META[s.platform]?.label || s.platform,
          url: s.url,
        })),
        links: enabledLinks.value.slice(0, 20).map(l => ({
          title: l.title,
          subtitle: l.subtitle || undefined,
          url: l.url,
          badge: l.badge || undefined,
          highlight: l.highlight || undefined,
        })),
      }
    },
  })

  useAgentTool(getCardLinksTool)
}
</script>

<template>
  <div
    class="w-full transition-colors duration-200"
    :class="[
      theme.pageClass,
      preview ? 'min-h-full py-6 px-4' : 'min-h-dvh py-10 px-4 sm:py-16 flex flex-col items-center justify-center',
    ]"
  >
    <div
      class="mx-auto w-full"
      :class="[
        preview ? 'max-w-sm' : 'max-w-md',
      ]"
    >
      <main
        class="w-full rounded-3xl transition-all"
        :class="[
          theme.cardClass,
          isCompact ? 'p-5 sm:p-6' : 'p-6 sm:p-8',
        ]"
      >
        <!-- Header / Profile -->
        <header
          class="flex flex-col items-center text-center"
          :class="isCompact ? 'gap-2.5' : 'gap-3.5'"
        >
          <div class="relative">
            <img
              v-if="card.avatarUrl"
              :src="card.avatarUrl"
              :alt="card.title"
              class="rounded-full object-cover ring-2 ring-black/5 dark:ring-white/15"
              :class="isCompact ? 'size-16' : 'size-20'"
              loading="eager"
              decoding="async"
            >
            <div
              v-else
              class="flex items-center justify-center rounded-full font-semibold tracking-tight ring-2 ring-black/5"
              :class="[
                isCompact ? 'size-16 text-lg' : 'size-20 text-xl',
                theme.socialClass,
              ]"
              :style="card.theme?.accentColor ? { backgroundColor: card.theme.accentColor, color: '#ffffff' } : undefined"
            >
              {{ initials }}
            </div>
          </div>

          <div class="space-y-1">
            <div class="flex flex-wrap items-center justify-center gap-2">
              <h1
                class="font-bold tracking-tight"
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
              class="text-sm font-medium"
              :class="theme.subtitleClass"
            >
              {{ card.subtitle }}
            </p>
          </div>

          <p
            v-if="card.bio"
            class="max-w-sm text-sm leading-relaxed whitespace-pre-line"
            :class="theme.bioClass"
          >
            {{ card.bio }}
          </p>

          <!-- Social Icon Bar -->
          <div
            v-if="card.socials && card.socials.length > 0"
            class="flex flex-wrap items-center justify-center gap-2 pt-1"
          >
            <a
              v-for="(social, idx) in card.socials"
              :key="`${social.platform}-${idx}`"
              :href="preview ? undefined : social.url"
              :target="preview || !isExternalUrl(social.url) ? undefined : '_blank'"
              :rel="isExternalUrl(social.url) ? 'noopener noreferrer' : undefined"
              :aria-label="social.label || SOCIAL_PLATFORM_META[social.platform]?.label || social.platform"
              :title="social.label || SOCIAL_PLATFORM_META[social.platform]?.label || social.platform"
              class="inline-flex size-9 items-center justify-center rounded-full transition-transform duration-150 hover:scale-105 active:scale-95"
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
            class="group relative flex items-center gap-3.5 px-4 transition-all duration-150 hover:-translate-y-0.5 active:translate-y-0"
            :class="[
              buttonRadius,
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
          class="mt-7 text-center text-xs"
          :class="theme.footerClass"
        >
          {{ card.footerText }}
        </footer>
      </main>
    </div>
  </div>
</template>
