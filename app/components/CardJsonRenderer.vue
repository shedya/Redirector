<script setup lang="ts">
import { UIcon } from '#components'
import { JSONUIProvider, Renderer } from '@json-render/vue'
import type { StyleValue } from 'vue'
import {
  validateCardJsonSpec,
  type CardJsonSpec,
} from '~~/shared/json-render/card-catalog'
import type { CardLocaleOverride } from '~~/shared/schemas/card'
import {
  CARD_THEME_PALETTES,
  type CardThemeMeta,
} from '~~/shared/utils/card-themes'
import {
  PUBLIC_UI_STRINGS,
  resolveLocalizedJsonSpec,
  type PublicLocale,
} from '~~/shared/utils/i18n'
import {
  CARD_JSON_CONTEXT_KEY,
  createCardJsonRegistry,
  type CardJsonRenderContext,
} from '~/utils/card-json-registry'

const props = withDefaults(defineProps<{
  spec: CardJsonSpec
  theme: CardThemeMeta
  isDark?: boolean
  locale?: PublicLocale
  i18nOverride?: CardLocaleOverride
  buttonRadius: string
  isCompact?: boolean
  accentColor?: string
  accentStyle?: StyleValue
  preview?: boolean
  onLinkClick?: (event: MouseEvent, url: string, title: string) => void
}>(), {
  isDark: undefined,
  locale: 'zh-CN',
  i18nOverride: undefined,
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
const localizedSpec = computed(() =>
  validated.value.valid && validated.value.spec
    ? resolveLocalizedJsonSpec(validated.value.spec, props.locale, props.i18nOverride)
    : null,
)

const renderContext = computed<CardJsonRenderContext>(() => ({
  theme: props.theme,
  isDark: props.isDark ?? CARD_THEME_PALETTES[props.theme.id]?.isDark ?? false,
  locale: props.locale,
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
    const uiStrings = PUBLIC_UI_STRINGS[props.locale] ?? PUBLIC_UI_STRINGS['zh-CN']
    const msg = typeof params.successMessage === 'string' && params.successMessage
      ? params.successMessage
      : uiStrings.copied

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
      v-if="validated.valid && localizedSpec"
      :registry="registry"
      :initial-state="localizedSpec.state"
      :handlers="actionHandlers"
    >
      <Renderer
        :spec="localizedSpec"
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

<style scoped>
:deep(.rc-badge) {
  background: var(--rc-badge-bg);
  color: var(--rc-badge-text);
  border: 1px solid var(--rc-badge-border);
}

:deep(.rc-sl-row) {
  color: var(--rc-title);
}

:deep(.rc-sl-row + .rc-sl-row) {
  border-top: 1px solid var(--rc-sl-divider);
}

:deep(.rc-sl-row:hover) {
  background: var(--rc-sl-row-hover);
}

:deep(.rc-sl-cta) {
  background: var(--rc-sl-cta-bg);
  color: var(--rc-sl-cta-text);
}

:deep(.rc-sl-row:hover .rc-sl-cta:not(.is-highlight)) {
  background: var(--rc-sl-cta-hover);
}

:deep(.rc-sl-cta.is-highlight) {
  background: var(--rc-hl-bg);
  color: var(--rc-hl-text);
}

:deep(.rc-brand-wordmark svg) {
  display: block;
  max-width: 100%;
  max-height: 100%;
  width: auto;
}
</style>

