<script setup lang="ts">
import type { BuildSnapshot } from '~~/shared/schemas/domain'
import {
  buildAnalyticsHeadScripts,
  resolveDomainAnalytics,
  sendClientAnalyticsBeacon,
} from '~~/shared/utils/analytics'

const runtimeConfig = useRuntimeConfig()
const { data: snapshot } = await useFetch<BuildSnapshot>('/api/_build/snapshot', {
  key: 'build-snapshot',
})

const homeMode = computed(() => snapshot.value?.domainConfig.homeMode ?? 'landing')

const homeCard = computed(() => {
  const cfg = snapshot.value?.domainConfig
  if (cfg?.homeMode !== 'card') return null
  const enabled = (snapshot.value?.cards ?? []).filter(c => c.enabled)
  if (cfg.homeCardSlug) {
    return enabled.find(c => c.slug === cfg.homeCardSlug) ?? enabled[0] ?? null
  }
  return enabled[0] ?? null
})

const landingTitle = computed(() => {
  return snapshot.value?.domainConfig.customPages?.landingTitle?.trim()
    || snapshot.value?.domainConfig.displayName
    || runtimeConfig.public.siteDomain
    || 'Redirector'
})

const landingDescription = computed(() => {
  return snapshot.value?.domainConfig.customPages?.landingDescription?.trim()
    || '由 Cloudflare Workers 静态边缘网络驱动的短链与聚合页面服务。'
})

const resolvedAnalytics = computed(() => {
  return resolveDomainAnalytics(
    snapshot.value?.domainConfig.analytics,
    snapshot.value?.domainConfig.webAnalyticsToken,
  )
})

const homeAnalyticsEnabled = computed(() => {
  if (homeMode.value === 'blank' && !runtimeConfig.public.enableAdmin) return false
  return !homeCard.value || Boolean(homeCard.value.analytics?.enableWebAnalytics)
})

const resolvedDomain = computed(() => {
  return snapshot.value?.domain || runtimeConfig.public.siteDomain || ''
})

let pageEnteredAt = 0
let leaveSent = false

function sendLandingLeave() {
  if (!import.meta.client || leaveSent || !homeAnalyticsEnabled.value || homeCard.value) return
  if (homeMode.value === 'blank' && !runtimeConfig.public.enableAdmin) return
  leaveSent = true
  sendClientAnalyticsBeacon(resolvedAnalytics.value, {
    event: 'pageleave',
    domain: resolvedDomain.value || window.location.hostname,
    path: window.location.pathname || '/',
    durationSeconds: pageEnteredAt ? (Date.now() - pageEnteredAt) / 1000 : 0,
  })
}

function handleVisibilityChange() {
  if (document.visibilityState === 'hidden') {
    sendLandingLeave()
  }
}

onMounted(() => {
  if (!import.meta.client || !homeAnalyticsEnabled.value || homeCard.value) return
  if (homeMode.value === 'blank' && !runtimeConfig.public.enableAdmin) return
  pageEnteredAt = Date.now()
  sendClientAnalyticsBeacon(resolvedAnalytics.value, {
    event: 'landing_view',
    domain: resolvedDomain.value || window.location.hostname,
    path: window.location.pathname || '/',
  })
  window.addEventListener('pagehide', sendLandingLeave)
  document.addEventListener('visibilitychange', handleVisibilityChange)
})

onBeforeUnmount(() => {
  if (!import.meta.client) return
  window.removeEventListener('pagehide', sendLandingLeave)
  document.removeEventListener('visibilitychange', handleVisibilityChange)
})

useHead(() => {
  if (homeMode.value === 'blank' && !runtimeConfig.public.enableAdmin) {
    return {
      title: '',
      meta: [{ name: 'robots', content: 'noindex, nofollow' }],
    }
  }

  const title = homeCard.value
    ? (homeCard.value.seo?.metaTitle || homeCard.value.title)
    : landingTitle.value

  return {
    title,
    meta: homeCard.value
      ? []
      : [{ name: 'description', content: landingDescription.value }],
    script: homeAnalyticsEnabled.value
      ? buildAnalyticsHeadScripts(resolvedAnalytics.value, resolvedDomain.value)
      : [],
  }
})
</script>

<template>
  <div
    v-if="homeMode === 'blank' && !runtimeConfig.public.enableAdmin"
    class="min-h-dvh"
  />

  <CardRenderer
    v-else-if="homeCard"
    :card="homeCard"
    :analytics="homeCard.analytics?.enableWebAnalytics ? resolvedAnalytics : undefined"
    :domain="resolvedDomain || undefined"
  />

  <div
    v-else
    class="flex min-h-dvh flex-col items-center justify-center bg-default px-4 py-16 text-default"
  >
    <div class="w-full max-w-md rounded-2xl border border-default bg-elevated p-8 text-center shadow-sm">
      <div class="mx-auto mb-4 flex size-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
        <UIcon name="i-lucide-waypoints" class="size-6" />
      </div>
      <h1 class="text-xl font-semibold tracking-tight text-highlighted">
        {{ landingTitle }}
      </h1>
      <p class="mt-2 text-sm text-muted">
        {{ landingDescription }}
      </p>

      <div
        v-if="snapshot && snapshot.cards.filter(c => c.enabled).length > 0"
        class="mt-6 space-y-2 text-left"
      >
        <p class="text-xs font-medium uppercase tracking-wider text-dimmed">
          公开聚合页
        </p>
        <a
          v-for="card in snapshot.cards.filter(c => c.enabled)"
          :key="card.slug"
          :href="`/${card.slug}`"
          class="flex items-center justify-between rounded-xl border border-default bg-default px-4 py-3 text-sm transition-colors hover:border-accented hover:bg-muted"
        >
          <span class="font-medium text-highlighted">{{ card.title }}</span>
          <span class="font-mono text-xs text-muted">/{{ card.slug }}</span>
        </a>
      </div>

      <div
        v-if="runtimeConfig.public.enableAdmin"
        class="mt-6 border-t border-muted pt-5"
      >
        <UButton
          to="/admin"
          label="进入管理后台"
          icon="i-lucide-shield-check"
          color="neutral"
          variant="outline"
          size="sm"
        />
      </div>
    </div>
  </div>
</template>
