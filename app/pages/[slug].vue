<script setup lang="ts">
import type { BuildSnapshot } from '~~/shared/schemas/domain'
import {
  buildAnalyticsHeadScripts,
  resolveDomainAnalytics,
} from '~~/shared/utils/analytics'

const route = useRoute()
const slug = computed(() => String(route.params.slug || ''))

const { data: snapshot } = await useFetch<BuildSnapshot>('/api/_build/snapshot', {
  key: 'build-snapshot',
})

const card = computed(() => {
  const target = slug.value
  return snapshot.value?.cards.find(
    c => c.enabled && (c.slug === target || c.slug.toLowerCase() === target.toLowerCase()),
  ) ?? null
})

if (!card.value) {
  throw createError({
    statusCode: 404,
    statusMessage: 'Page not found',
  })
}

const resolvedAnalytics = computed(() => {
  return resolveDomainAnalytics(
    snapshot.value?.domainConfig.analytics,
    snapshot.value?.domainConfig.webAnalyticsToken,
  )
})

const cardAnalyticsEnabled = computed(() => Boolean(card.value?.analytics?.enableWebAnalytics))

useHead(() => {
  const current = card.value
  if (!current) return {}

  const title = current.seo?.metaTitle || current.title
  const description = current.seo?.metaDescription || current.bio || current.subtitle || ''

  return {
    title,
    meta: [
      { name: 'description', content: description },
      { property: 'og:type', content: 'website' },
      { property: 'og:title', content: title },
      { property: 'og:description', content: description },
      { name: 'twitter:card', content: current.seo?.ogImage ? 'summary_large_image' : 'summary' },
      { name: 'twitter:title', content: title },
      { name: 'twitter:description', content: description },
      ...(current.seo?.ogImage
        ? [
            { property: 'og:image', content: current.seo.ogImage },
            { name: 'twitter:image', content: current.seo.ogImage },
          ]
        : []),
      ...(current.seo?.noindex ? [{ name: 'robots', content: 'noindex, nofollow' }] : []),
    ],
    script: cardAnalyticsEnabled.value
      ? buildAnalyticsHeadScripts(resolvedAnalytics.value, snapshot.value?.domain)
      : [],
  }
})
</script>

<template>
  <CardRenderer
    v-if="card"
    :card="card"
    :analytics="cardAnalyticsEnabled ? resolvedAnalytics : undefined"
    :domain="snapshot?.domain"
  />
</template>
