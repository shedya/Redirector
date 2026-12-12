<script setup lang="ts">
import type { NuxtError } from '#app'

const props = defineProps<{
  error: NuxtError
}>()

const statusCode = computed(() => props.error?.statusCode || 404)
</script>

<template>
  <div class="flex min-h-dvh flex-col items-center justify-center bg-default px-4 py-16 text-default">
    <div class="w-full max-w-sm rounded-2xl border border-default bg-elevated p-8 text-center shadow-xs">
      <p class="font-mono text-sm font-semibold text-primary">
        {{ statusCode }}
      </p>
      <h1 class="mt-2 text-xl font-semibold text-highlighted">
        {{ statusCode === 404 ? '链接不存在或已失效' : '请求处理出错' }}
      </h1>
      <p class="mt-2 text-sm text-muted">
        {{ error?.statusMessage || '请稍后重试或返回首页。' }}
      </p>
      <div class="mt-6">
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
