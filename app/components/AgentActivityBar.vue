<script setup lang="ts">
const { current, activities, stop } = useAgentActivity()
</script>

<template>
  <Transition
    enter-active-class="transition duration-200 ease-out"
    enter-from-class="translate-y-2 opacity-0"
    enter-to-class="translate-y-0 opacity-100"
    leave-active-class="transition duration-150 ease-in"
    leave-from-class="translate-y-0 opacity-100"
    leave-to-class="translate-y-2 opacity-0"
  >
    <div
      v-if="current"
      role="status"
      aria-live="polite"
      class="fixed right-4 bottom-4 z-50 flex max-w-md items-center gap-3 rounded-2xl border border-primary/30 bg-elevated/95 px-4 py-3 shadow-lg backdrop-blur-md"
    >
      <span class="relative flex size-2.5 shrink-0">
        <span class="absolute inline-flex size-full animate-ping rounded-full bg-primary opacity-75" />
        <span class="relative inline-flex size-2.5 rounded-full bg-primary" />
      </span>

      <div class="min-w-0 flex-1">
        <div class="flex items-center gap-2">
          <span class="text-xs font-semibold text-highlighted">WebMCP Agent 运行中</span>
          <UBadge
            color="primary"
            variant="subtle"
            size="xs"
            class="font-mono"
            :label="current.tool"
          />
          <UBadge
            v-if="activities.length > 1"
            color="neutral"
            variant="soft"
            size="xs"
            :label="`+${activities.length - 1}`"
          />
        </div>
        <p class="mt-0.5 truncate text-xs text-muted">
          {{ current.message }}
        </p>
      </div>

      <UButton
        label="停止"
        icon="i-lucide-square"
        color="error"
        variant="soft"
        size="xs"
        @click="stop"
      />
    </div>
  </Transition>
</template>
