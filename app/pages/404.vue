<script setup lang="ts">
useHead({
  title: '404 · 页面不存在',
  meta: [{ name: 'robots', content: 'noindex, nofollow' }],
})
</script>

<template>
  <div class="flex min-h-dvh flex-col items-center justify-center bg-default px-4 py-16 text-default">
    <div class="w-full max-w-sm rounded-2xl border border-default bg-elevated p-8 text-center shadow-xs">
      <p class="font-mono text-sm font-semibold text-primary">
        404
      </p>
      <h1 class="mt-2 text-xl font-semibold text-highlighted">
        链接不存在或已失效
      </h1>
      <p class="mt-2 text-sm text-muted">
        请检查访问的短链拼写是否正确，或返回首页查看可用入口。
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
