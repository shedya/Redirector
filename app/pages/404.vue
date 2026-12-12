<script setup lang="ts">
import type { BuildSnapshot } from '~~/shared/schemas/domain'

const { data: snapshot } = await useFetch<BuildSnapshot>('/api/_build/snapshot', {
  key: 'build-snapshot-404',
})

const isBlank404 = computed(() => {
  return (snapshot.value?.domainConfig.customPages?.notFoundMode ?? 'blank') === 'blank'
})

const notFoundTitle = computed(() => {
  return snapshot.value?.domainConfig.customPages?.notFoundTitle?.trim() || '链接不存在或已失效'
})

const notFoundDescription = computed(() => {
  return snapshot.value?.domainConfig.customPages?.notFoundDescription?.trim()
    || '请检查访问的短链拼写是否正确，或返回首页查看可用入口。'
})

const showHomeLink = computed(() => {
  if (snapshot.value?.domainConfig.homeMode === '404') return false
  return snapshot.value?.domainConfig.customPages?.notFoundShowHomeLink !== false
})

useHead(() => ({
  title: isBlank404.value ? '' : `404 · ${notFoundTitle.value}`,
  meta: [{ name: 'robots', content: 'noindex, nofollow' }],
}))
</script>

<template>
  <div v-if="isBlank404" class="min-h-dvh" />

  <div v-else class="flex min-h-dvh flex-col items-center justify-center bg-default px-4 py-16 text-default">
    <div class="w-full max-w-sm rounded-2xl border border-default bg-elevated p-8 text-center shadow-xs">
      <p class="font-mono text-sm font-semibold text-primary">
        404
      </p>
      <h1 class="mt-2 text-xl font-semibold text-highlighted">
        {{ notFoundTitle }}
      </h1>
      <p class="mt-2 text-sm text-muted">
        {{ notFoundDescription }}
      </p>
      <div v-if="showHomeLink" class="mt-6">
        <UButton
          to="/"
          label="返回首页"
          icon="i-lucide-arrow-left"
          color="neutral"
          variant="outline"
        />
      </div>
    </div>
  </div>
</template>
