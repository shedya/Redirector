<script setup lang="ts">
import type { BuildSnapshot } from '~~/shared/schemas/domain'
import {
  buildAnalyticsHeadScripts,
  resolveDomainAnalytics,
} from '~~/shared/utils/analytics'

const runtimeConfig = useRuntimeConfig()
const { data: snapshot } = await useFetch<BuildSnapshot>('/api/_build/snapshot', {
  key: 'build-snapshot',
})

const homeCard = computed(() => {
  const cfg = snapshot.value?.domainConfig
  if (cfg?.homeMode !== 'card' || !cfg.homeCardSlug) return null
  return snapshot.value?.cards.find(c => c.enabled && c.slug === cfg.homeCardSlug) ?? null
})

const resolvedAnalytics = computed(() => {
  return resolveDomainAnalytics(
    snapshot.value?.domainConfig.analytics,
    snapshot.value?.domainConfig.webAnalyticsToken,
  )
})

const homeAnalyticsEnabled = computed(() => {
  return !homeCard.value || Boolean(homeCard.value.analytics?.enableWebAnalytics)
})

const resolvedDomain = computed(() => {
  return snapshot.value?.domain || runtimeConfig.public.siteDomain || ''
})

useHead(() => {
  const title = homeCard.value
    ? (homeCard.value.seo?.metaTitle || homeCard.value.title)
    : (snapshot.value?.domainConfig.displayName || runtimeConfig.public.siteDomain || 'Redirector')

  return {
    title,
    script: homeAnalyticsEnabled.value
      ? buildAnalyticsHeadScripts(resolvedAnalytics.value, resolvedDomain.value)
      : [],
  }
})
</script>

<template>
  <CardRenderer
    v-if="homeCard"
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
        {{ snapshot?.domainConfig.displayName || runtimeConfig.public.siteDomain }}
      </h1>
      <p class="mt-2 text-sm text-muted">
        由 Cloudflare Workers 静态边缘网络驱动的短链与聚合页面服务。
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
