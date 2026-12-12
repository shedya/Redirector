<script setup lang="ts">
import { UIcon } from '#components'
import { JSONUIProvider, Renderer } from '@json-render/vue'
import type { StyleValue } from 'vue'
import {
  validateCardJsonSpec,
  type CardJsonSpec,
} from '~~/shared/json-render/card-catalog'
import type { CardThemeMeta } from '~~/shared/utils/card-themes'
import {
  CARD_JSON_CONTEXT_KEY,
  createCardJsonRegistry,
  type CardJsonRenderContext,
} from '~/utils/card-json-registry'

const props = withDefaults(defineProps<{
  spec: CardJsonSpec
  theme: CardThemeMeta
  buttonRadius: string
  isCompact?: boolean
  accentColor?: string
  accentStyle?: StyleValue
  preview?: boolean
  onLinkClick?: (event: MouseEvent, url: string, title: string) => void
}>(), {
  isCompact: false,
  preview: false,
})

const { registry } = createCardJsonRegistry()

const copyNotice = ref('')
let copyNoticeTimer: ReturnType<typeof setTimeout> | null = null

function showNotice(message: string) {
  copyNotice.value = message
  if (copyNoticeTimer) clearTimeout(copyNoticeTimer)
  copyNoticeTimer = setTimeout(() => {
    copyNotice.value = ''
  }, 2200)
}

onBeforeUnmount(() => {
  if (copyNoticeTimer) clearTimeout(copyNoticeTimer)
})

const validated = computed(() => validateCardJsonSpec(props.spec))

const renderContext = computed<CardJsonRenderContext>(() => ({
  theme: props.theme,
  buttonRadius: props.buttonRadius,
  isCompact: props.isCompact,
  accentColor: props.accentColor,
  accentStyle: props.accentStyle,
  preview: props.preview,
  iconComponent: UIcon,
  onLinkClick: (event, url, title) => {
    props.onLinkClick?.(event, url, title)
  },
  onCopyFeedback: showNotice,
}))

provide(CARD_JSON_CONTEXT_KEY, renderContext)

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!import.meta.client) return false
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  }
  catch {
    // Fallback below
  }
  try {
    const textarea = document.createElement('textarea')
    textarea.value = text
    textarea.setAttribute('readonly', '')
    textarea.style.position = 'fixed'
    textarea.style.opacity = '0'
    document.body.appendChild(textarea)
    textarea.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(textarea)
    return ok
  }
  catch {
    return false
  }
}

const actionHandlers = {
  copy_text: async (params: Record<string, unknown>) => {
    const text = typeof params.text === 'string' ? params.text : ''
    if (!text) return
    const msg = typeof params.successMessage === 'string' && params.successMessage
      ? params.successMessage
      : '已复制到剪贴板'

    if (props.preview) {
      showNotice(`预览模式 · 将复制: ${text}`)
      return
    }
    const copied = await copyTextToClipboard(text)
    showNotice(copied ? msg : `请手动复制: ${text}`)
  },
  open_url: async (params: Record<string, unknown>) => {
    const url = typeof params.url === 'string' ? params.url : ''
    const title = typeof params.title === 'string' ? params.title : url
    if (!url) return

    if (props.preview) {
      showNotice(`预览模式 · 目标: ${url}`)
      return
    }

    if (import.meta.client) {
      const fakeEvent = new MouseEvent('click')
      props.onLinkClick?.(fakeEvent, url, title)
      if (/^https?:\/\//i.test(url)) {
        window.open(url, '_blank', 'noopener,noreferrer')
      }
      else if (url.startsWith('/') || url.startsWith('mailto:')) {
        window.location.href = url
      }
    }
  },
}
</script>

<template>
  <div class="w-full space-y-3">
    <div
      v-if="copyNotice"
      role="status"
      aria-live="polite"
      class="rounded-xl px-3 py-2 text-center text-xs font-medium shadow-xs"
      :class="theme.badgeClass"
    >
      {{ copyNotice }}
    </div>

    <JSONUIProvider
      v-if="validated.valid && validated.spec"
      :registry="registry"
      :initial-state="validated.spec.state"
      :handlers="actionHandlers"
    >
      <Renderer
        :spec="validated.spec"
        :registry="registry"
      />
    </JSONUIProvider>

    <div
      v-else
      class="rounded-2xl border border-dashed border-amber-500/40 bg-amber-500/10 p-4 text-left text-xs"
    >
      <p class="font-semibold">
        json-render Spec 校验未通过
      </p>
      <ul class="mt-1.5 list-disc space-y-0.5 pl-4 opacity-85">
        <li
          v-for="(issue, idx) in validated.issues.slice(0, 4)"
          :key="idx"
        >
          {{ issue.path ? `${issue.path}: ` : '' }}{{ issue.message }}
        </li>
      </ul>
    </div>
  </div>
</template>
