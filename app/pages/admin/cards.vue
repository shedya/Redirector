<script setup lang="ts">
import {
  autoFixAndValidateCardJsonSpec,
  buildCardAiPrompt,
  CARD_CATALOG_REFERENCE,
  CARD_JSON_PRESETS,
  CARD_SKILL_RAW_URL,
  cardToJsonRenderSpec,
  parseAiCardSpecOutput,
  validateCardJsonSpec,
  type CardAiPromptMode,
  type CardJsonSpec,
  type CardSpecValidationIssue,
} from '~~/shared/json-render/card-catalog'
import {
  cardInputSchema,
  createDefaultCardI18n,
  createDefaultCardTheme,
  resolveCardI18n,
  type CardBackgroundType,
  type CardConfig,
  type CardLinkItem,
  type CardRenderMode,
  type CardSocialItem,
  type CardThemePreset,
  type SocialPlatform,
} from '~~/shared/schemas/card'
import {
  BRAND_LOGO_LIBRARY,
  renderBrandLogoSvg,
  type BrandLogoEntry,
} from '~~/shared/utils/brand-logos'
import {
  CARD_CUSTOM_CSS_SELECTORS,
  CARD_GRADIENT_PRESETS,
  CARD_THEMES,
  CARD_THEME_PALETTES,
  COMMON_LINK_ICONS,
  SOCIAL_PLATFORM_META,
} from '~~/shared/utils/card-themes'
import { HistoryStack } from '~~/shared/utils/history-stack'
import {
  PUBLIC_LOCALES,
  PUBLIC_LOCALE_META,
  type PublicLocale,
} from '~~/shared/utils/i18n'
import { generateRandomSlug } from '~~/shared/utils/random-slug'
import { extractErrorMessage } from '~/composables/useAdminState'

definePageMeta({ layout: 'admin' })
const { t } = useAdminI18n()
useHead({ title: computed(() => `${t('cards.title')} · Redirector`) })

const toast = useToast()
const {
  activeDomain,
  activeDomainItem,
  hasDirectDeploy,
  canPublishActiveDomain,
  publishing,
  refreshDomains,
  publishActiveDomain,
} = useAdminState()

const loading = ref(false)
const saving = ref(false)
const deleting = ref(false)
const cards = ref<CardConfig[]>([])
const selectedOriginalSlug = ref<string | null>(null)
const editorTab = ref('basic')
const jsonSpecText = ref('')
const jsonSpecError = ref<string | null>(null)
const jsonSpecIssues = ref<CardSpecValidationIssue[]>([])
const showCatalogDocs = ref(false)
const previewLocale = ref<PublicLocale | undefined>(undefined)
const i18nEditLocale = ref<PublicLocale>('en')

const publicLocaleItems = PUBLIC_LOCALES.map(loc => ({
  label: `${PUBLIC_LOCALE_META[loc].label} (${loc})`,
  value: loc,
}))

const previewLocaleItems = [
  { label: 'Auto', value: '__auto__' },
  ...PUBLIC_LOCALES.map(loc => ({
    label: PUBLIC_LOCALE_META[loc].label,
    value: loc,
  })),
]

const selectedPreviewLocale = computed({
  get: () => previewLocale.value ?? '__auto__',
  set: (val: string) => {
    previewLocale.value = val === '__auto__' ? undefined : (val as PublicLocale)
  },
})

function createEmptyCard(): CardConfig {
  const now = new Date().toISOString()
  return {
    version: 1,
    slug: '',
    enabled: true,
    renderMode: 'standard',
    title: '新聚合卡片',
    subtitle: activeDomain.value ? `@${activeDomain.value}` : '',
    bio: '',
    avatarUrl: undefined,
    badge: '',
    audioPreview: {
      url: undefined,
      title: '',
      artist: '',
    },
    theme: createDefaultCardTheme('glass'),
    socials: [],
    links: [
      {
        id: `lnk_${Date.now().toString(36)}`,
        title: '主推链接',
        subtitle: '点击访问',
        url: 'https://example.com',
        icon: 'i-lucide-arrow-up-right',
        brandLogo: '',
        logoUrl: undefined,
        actionText: '',
        badge: '',
        highlight: true,
        enabled: true,
      },
    ],
    jsonSpec: undefined,
    i18n: createDefaultCardI18n(),
    seo: {
      metaTitle: '',
      metaDescription: '',
      ogImage: undefined,
      noindex: false,
    },
    analytics: {
      enableWebAnalytics: true,
    },
    footerText: activeDomain.value ? `Powered by ${activeDomain.value}` : '',
    createdAt: now,
    updatedAt: now,
  }
}

const draft = ref<CardConfig>(createEmptyCard())

const draftHistory = new HistoryStack<CardConfig>(draft.value, { maxSize: 60 })
const historyTick = ref(0)
let historyCommitTimer: ReturnType<typeof setTimeout> | null = null
let isApplyingHistory = false

const canUndo = computed(() => {
  void historyTick.value
  return draftHistory.canUndo
})
const canRedo = computed(() => {
  void historyTick.value
  return draftHistory.canRedo
})
const undoCount = computed(() => {
  void historyTick.value
  return draftHistory.undoCount
})
const redoCount = computed(() => {
  void historyTick.value
  return draftHistory.redoCount
})

function clearHistoryCommitTimer() {
  if (historyCommitTimer) {
    clearTimeout(historyCommitTimer)
    historyCommitTimer = null
  }
}

function commitHistoryNow() {
  clearHistoryCommitTimer()
  if (draftHistory.commitPending()) {
    historyTick.value++
  }
}

function resetDraftHistory(value: CardConfig) {
  clearHistoryCommitTimer()
  draftHistory.reset(value)
  historyTick.value++
}

function replaceDraftHistoryPresent(value: CardConfig) {
  clearHistoryCommitTimer()
  draftHistory.replacePresent(value)
  historyTick.value++
}

function applyDraftWithoutRecording(next: CardConfig) {
  clearHistoryCommitTimer()
  isApplyingHistory = true
  draft.value = next
  syncJsonTextFromDraft()
  nextTick(() => {
    isApplyingHistory = false
  })
}

function undoDraft() {
  clearHistoryCommitTimer()
  const previous = draftHistory.undo()
  if (!previous) return
  historyTick.value++
  applyDraftWithoutRecording(previous)
}

function redoDraft() {
  clearHistoryCommitTimer()
  const next = draftHistory.redo()
  if (!next) return
  historyTick.value++
  applyDraftWithoutRecording(next)
}

watch(draft, (val) => {
  if (isApplyingHistory) return
  draftHistory.stage(val)
  historyTick.value++
  clearHistoryCommitTimer()
  historyCommitTimer = setTimeout(() => {
    historyCommitTimer = null
    if (draftHistory.commitPending()) {
      historyTick.value++
    }
  }, 400)
}, { deep: true })

function isTextEditingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  if (target.tagName === 'TEXTAREA') return true
  if (target.tagName === 'INPUT') {
    const type = (target as HTMLInputElement).type.toLowerCase()
    return !['checkbox', 'radio', 'range', 'color', 'button', 'submit', 'reset'].includes(type)
  }
  return false
}

function handleEditorKeydown(event: KeyboardEvent) {
  if (!activeDomain.value || cardPreviewModalOpen.value || promptModalOpen.value) return
  if (!(event.metaKey || event.ctrlKey) || event.altKey) return
  if (isTextEditingTarget(event.target)) return

  const key = event.key.toLowerCase()
  if (key === 'z' && !event.shiftKey) {
    if (!draftHistory.canUndo) return
    event.preventDefault()
    undoDraft()
  }
  else if ((key === 'z' && event.shiftKey) || (key === 'y' && !event.metaKey)) {
    if (!draftHistory.canRedo) return
    event.preventDefault()
    redoDraft()
  }
}

onMounted(() => {
  if (import.meta.client) {
    window.addEventListener('keydown', handleEditorKeydown)
  }
})

onBeforeUnmount(() => {
  clearHistoryCommitTimer()
  if (import.meta.client) {
    window.removeEventListener('keydown', handleEditorKeydown)
  }
})

const audioPreviewUrl = computed({
  get: () => draft.value.audioPreview?.url ?? '',
  set: (val: string) => {
    draft.value.audioPreview = {
      title: draft.value.audioPreview?.title ?? '',
      artist: draft.value.audioPreview?.artist ?? '',
      url: val || undefined,
    }
  },
})

const audioPreviewArtist = computed({
  get: () => draft.value.audioPreview?.artist ?? '',
  set: (val: string) => {
    draft.value.audioPreview = {
      url: draft.value.audioPreview?.url,
      title: draft.value.audioPreview?.title ?? '',
      artist: val,
    }
  },
})

const audioPreviewTitle = computed({
  get: () => draft.value.audioPreview?.title ?? '',
  set: (val: string) => {
    draft.value.audioPreview = {
      url: draft.value.audioPreview?.url,
      artist: draft.value.audioPreview?.artist ?? '',
      title: val,
    }
  },
})

function ensureDraftI18n() {
  if (!draft.value.i18n) {
    draft.value.i18n = createDefaultCardI18n()
  }
  if (!draft.value.i18n.translations) {
    draft.value.i18n.translations = {}
  }
  return draft.value.i18n
}

const i18nAutoDetect = computed({
  get: () => draft.value.i18n?.autoDetect ?? true,
  set: (val: boolean) => {
    ensureDraftI18n().autoDetect = val
  },
})

const i18nShowSwitcher = computed({
  get: () => draft.value.i18n?.showLanguageSwitcher ?? true,
  set: (val: boolean) => {
    ensureDraftI18n().showLanguageSwitcher = val
  },
})

const i18nDefaultLocale = computed({
  get: () => draft.value.i18n?.defaultLocale ?? 'zh-CN',
  set: (val: PublicLocale) => {
    ensureDraftI18n().defaultLocale = val
  },
})

function makeI18nFieldComputed(field: 'title' | 'subtitle' | 'bio' | 'badge' | 'footerText') {
  return computed({
    get: () => draft.value.i18n?.translations?.[i18nEditLocale.value]?.[field] ?? '',
    set: (val: string) => {
      const cfg = ensureDraftI18n()
      const loc = i18nEditLocale.value
      const current = { ...(cfg.translations[loc] ?? {}) }
      if (val.trim()) {
        current[field] = val
      }
      else {
        delete current[field]
      }
      if (Object.keys(current).length === 0) {
        delete cfg.translations[loc]
      }
      else {
        cfg.translations[loc] = current
      }
    },
  })
}

const i18nFieldTitle = makeI18nFieldComputed('title')
const i18nFieldSubtitle = makeI18nFieldComputed('subtitle')
const i18nFieldBadge = makeI18nFieldComputed('badge')
const i18nFieldBio = makeI18nFieldComputed('bio')
const i18nFieldFooter = makeI18nFieldComputed('footerText')

const editorTabs = computed(() => [
  { label: t('cards.tabProfile'), value: 'basic', icon: 'i-lucide-user' },
  {
    label: t('cards.tabJson'),
    value: 'json',
    icon: 'i-lucide-blocks',
  },
  { label: t('cards.tabLinks'), value: 'links', icon: 'i-lucide-link' },
  { label: '社交图标', value: 'socials', icon: 'i-lucide-share-2' },
  { label: t('cards.tabTheme'), value: 'theme', icon: 'i-lucide-palette' },
  { label: t('cards.tabSeo'), value: 'seo', icon: 'i-lucide-languages' },
])

const jsonElementCount = computed(() => {
  const elements = draft.value.jsonSpec?.elements
  return elements ? Object.keys(elements).length : 0
})

function syncJsonTextFromDraft() {
  if (draft.value.jsonSpec) {
    jsonSpecText.value = JSON.stringify(draft.value.jsonSpec, null, 2)
    jsonSpecError.value = null
    jsonSpecIssues.value = []
  }
  else {
    jsonSpecText.value = ''
    jsonSpecError.value = null
    jsonSpecIssues.value = []
  }
}

function handleJsonSpecTextInput(rawText: string) {
  jsonSpecText.value = rawText
  const trimmed = rawText.trim()
  if (!trimmed) {
    jsonSpecError.value = draft.value.renderMode === 'json-render' ? 'JSON Spec 不能为空' : null
    jsonSpecIssues.value = []
    draft.value.jsonSpec = undefined
    return
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(trimmed)
  }
  catch (err) {
    jsonSpecError.value = `JSON 语法错误：${err instanceof Error ? err.message : '无法解析'}`
    jsonSpecIssues.value = []
    return
  }

  const result = validateCardJsonSpec(parsed)
  if (!result.valid || !result.spec) {
    jsonSpecError.value = `Catalog 校验未通过（${result.issues.length} 项）`
    jsonSpecIssues.value = result.issues
    return
  }

  jsonSpecError.value = null
  jsonSpecIssues.value = []
  draft.value.jsonSpec = result.spec
}

function setRenderMode(mode: CardRenderMode) {
  commitHistoryNow()
  draft.value.renderMode = mode
  if (mode === 'json-render') {
    if (!draft.value.jsonSpec) {
      draft.value.jsonSpec = cardToJsonRenderSpec(draft.value)
      syncJsonTextFromDraft()
    }
    editorTab.value = 'json'
  }
}

function convertStandardToJsonSpec() {
  commitHistoryNow()
  draft.value.renderMode = 'json-render'
  draft.value.jsonSpec = cardToJsonRenderSpec(draft.value)
  syncJsonTextFromDraft()
  toast.add({
    title: '已从标准卡片生成 json-render Spec',
    description: '现在可以自由增删 Grid、Metric、Callout、ActionButton 等组件。',
    color: 'success',
  })
}

function applyJsonPreset(presetId: string) {
  const preset = CARD_JSON_PRESETS.find(p => p.id === presetId)
  if (!preset) return
  commitHistoryNow()
  draft.value.renderMode = 'json-render'
  if (preset.recommendedTheme) {
    if (preset.recommendedTheme.preset) draft.value.theme.preset = preset.recommendedTheme.preset
    if (preset.recommendedTheme.backgroundType) draft.value.theme.backgroundType = preset.recommendedTheme.backgroundType
    if (preset.recommendedTheme.surfaceStyle) draft.value.theme.surfaceStyle = preset.recommendedTheme.surfaceStyle
    if (preset.recommendedTheme.cardMaxWidth) draft.value.theme.cardMaxWidth = preset.recommendedTheme.cardMaxWidth
  }
  draft.value.jsonSpec = preset.build({
    title: draft.value.title,
    subtitle: draft.value.subtitle,
    domain: activeDomain.value || undefined,
    avatarUrl: draft.value.avatarUrl,
    currentCard: draft.value,
  })
  syncJsonTextFromDraft()
  toast.add({
    title: `已套用模板「${preset.name}」`,
    description: '右侧预览已实时更新，可继续按需编辑 JSON 或切换主题。',
    color: 'success',
  })
}

const aiGoalInput = ref('')
const aiPromptPreviewMode = ref<CardAiPromptMode>('create')
const showPromptPreview = ref(false)
const promptModalOpen = ref(false)
const cardPreviewModalOpen = ref(false)
const cardPreviewViewport = ref<'mobile' | 'desktop'>('mobile')

function openPromptModal(mode?: CardAiPromptMode) {
  if (mode) {
    aiPromptPreviewMode.value = mode
  }
  else {
    aiPromptPreviewMode.value = draft.value.jsonSpec ? 'refine' : 'create'
  }
  promptModalOpen.value = true
}

function getPromptForMode(mode: CardAiPromptMode): string {
  return buildCardAiPrompt({
    mode,
    userGoal: aiGoalInput.value,
    domain: activeDomain.value || undefined,
    slug: draft.value.slug || undefined,
    title: draft.value.title || undefined,
    subtitle: draft.value.subtitle || undefined,
    themePreset: draft.value.theme.preset,
    currentSpec: draft.value.jsonSpec,
    currentCard: draft.value,
  })
}

const previewAiPromptText = computed(() => getPromptForMode(aiPromptPreviewMode.value))

function applySmartParsedText(raw: string): boolean {
  const parsed = parseAiCardSpecOutput(raw, draft.value.jsonSpec)
  if (parsed.valid && parsed.spec) {
    commitHistoryNow()
    draft.value.renderMode = 'json-render'
    draft.value.jsonSpec = parsed.spec
    syncJsonTextFromDraft()
    editorTab.value = 'json'
    promptModalOpen.value = false
    const formatLabel = parsed.sourceFormat === 'jsonl-patch'
      ? 'JSONL Patch 流'
      : parsed.sourceFormat === 'markdown-json'
        ? 'Markdown 代码块'
        : 'JSON Spec'
    toast.add({
      title: `已识别并应用 ${formatLabel}（${Object.keys(parsed.spec.elements).length} 个组件）`,
      description: parsed.fixes.length > 0 ? `自动修复：${parsed.fixes[0]}` : '右侧预览已实时刷新，确认无误后点击「保存卡片到 D1」。',
      color: 'success',
      icon: 'i-lucide-sparkles',
    })
    return true
  }

  jsonSpecText.value = raw
  jsonSpecError.value = `解析或校验未通过（${parsed.issues.length} 项）`
  jsonSpecIssues.value = parsed.issues
  toast.add({
    title: '未能通过 Catalog 校验',
    description: parsed.issues[0]?.message || '请检查 AI 输出是否为合法的 json-render JSON',
    color: 'warning',
  })
  return false
}

function formatJsonSpec() {
  const trimmed = jsonSpecText.value.trim()
  if (!trimmed) return
  try {
    const parsed = JSON.parse(trimmed)
    jsonSpecText.value = JSON.stringify(parsed, null, 2)
    handleJsonSpecTextInput(jsonSpecText.value)
  }
  catch {
    applySmartParsedText(trimmed)
  }
}

function autoFixJsonSpec() {
  const trimmed = jsonSpecText.value.trim()
  if (!trimmed) return
  applySmartParsedText(trimmed)
}

async function pasteAiOutputFromClipboard() {
  if (!import.meta.client) return
  if (!navigator.clipboard?.readText) {
    toast.add({
      title: '当前浏览器不支持直接读取剪贴板',
      description: '请直接 Ctrl/Cmd+V 粘贴到下方文本框，再点「智能提取 / 修复」。',
      color: 'warning',
    })
    return
  }
  try {
    const text = await navigator.clipboard.readText()
    if (!text.trim()) {
      toast.add({
        title: '剪贴板为空',
        description: '请先复制 AI 生成的 JSON 或整段回复。',
        color: 'warning',
      })
      return
    }
    applySmartParsedText(text)
  }
  catch {
    toast.add({
      title: '无法读取剪贴板权限',
      description: '请直接粘贴到下方文本框后点击「智能提取 / 修复」。',
      color: 'warning',
    })
  }
}

async function copyAiPrompt(mode: CardAiPromptMode) {
  if (!import.meta.client) return
  aiPromptPreviewMode.value = mode
  const prompt = getPromptForMode(mode)
  const labelMap: Record<CardAiPromptMode, string> = {
    create: '「新建卡片」AI 提示词',
    refine: '「基于当前卡片改稿」AI 提示词',
    system: '「纯 System 规范」提示词',
    skill: '「Agent Skill (SKILL.md)」全文',
  }

  try {
    await navigator.clipboard.writeText(prompt)
    toast.add({
      title: `已复制${labelMap[mode]}`,
      description: '直接发给 ChatGPT / Claude / Gemini / DeepSeek，收到回复后点「智能粘贴 AI 结果」即可。',
      color: 'success',
      icon: 'i-lucide-sparkles',
    })
  }
  catch {
    showPromptPreview.value = true
    promptModalOpen.value = true
    toast.add({
      title: '剪贴板写入受限，已打开预览弹窗供手动复制',
      color: 'warning',
    })
  }
}

async function copySkillRawUrl() {
  if (!import.meta.client) return
  try {
    await navigator.clipboard.writeText(CARD_SKILL_RAW_URL)
    toast.add({
      title: '已复制 Skill Raw 链接',
      description: CARD_SKILL_RAW_URL,
      color: 'success',
      icon: 'i-lucide-link',
    })
  }
  catch {
    promptModalOpen.value = true
    toast.add({
      title: '剪贴板写入受限，请在弹窗顶部手动复制 Skill Raw 链接',
      color: 'warning',
    })
  }
}

const buttonStyleOptions = [
  { label: '圆角卡片 (rounded)', value: 'rounded' },
  { label: '胶囊按钮 (pill)', value: 'pill' },
  { label: '利落方角 (sharp)', value: 'sharp' },
]

const layoutOptions = [
  { label: '标准舒展', value: 'centered' },
  { label: '紧凑模式', value: 'compact' },
  { label: '媒体发行页 (Smart Link)', value: 'smartlink' },
]

const backgroundTypeOptions: Array<{ label: string, value: CardBackgroundType, icon: string }> = [
  { label: '沿用预设', value: 'preset', icon: 'i-lucide-sparkles' },
  { label: '封面模糊', value: 'cover-blur', icon: 'i-lucide-disc-3' },
  { label: '纯色', value: 'solid', icon: 'i-lucide-paint-bucket' },
  { label: '渐变', value: 'gradient', icon: 'i-lucide-blend' },
  { label: '背景图', value: 'image', icon: 'i-lucide-image' },
]

const backgroundPatternOptions = [
  { label: '无纹理', value: 'none' },
  { label: '极简点阵', value: 'dots' },
  { label: '细线网格', value: 'grid' },
  { label: '弥散光晕', value: 'mesh' },
]

const surfaceStyleOptions = [
  { label: '跟随预设', value: 'default' },
  { label: '纯色实体', value: 'solid' },
  { label: '磨砂玻璃', value: 'glass' },
  { label: '极简描边', value: 'outline' },
  { label: '无边框悬浮', value: 'frameless' },
]

const cardMaxWidthOptions = [
  { label: '精致窄版 (420px)', value: 'sm' },
  { label: '标准居中 (500px)', value: 'md' },
  { label: '宽敞展示 (620px)', value: 'lg' },
  { label: '超宽画布 (760px)', value: 'xl' },
]

const cardRadiusOptions = [
  { label: '小圆角 (12px)', value: 'sm' },
  { label: '中圆角 (20px)', value: 'md' },
  { label: '大圆角 (28px)', value: 'lg' },
  { label: '超大圆角 (36px)', value: 'xl' },
]

const shadowOptions = [
  { label: '无阴影', value: 'none' },
  { label: '轻柔阴影', value: 'sm' },
  { label: '标准立体', value: 'md' },
  { label: '强烈悬浮', value: 'lg' },
]

const bannerHeightOptions = [
  { label: '矮 (112px)', value: 'sm' },
  { label: '中 (152px)', value: 'md' },
  { label: '高 (196px)', value: 'lg' },
]

const avatarShapeOptions = [
  { label: '经典圆形', value: 'circle' },
  { label: '圆角矩形', value: 'rounded' },
  { label: '利落方形', value: 'square' },
]

const fontFamilyOptions = [
  { label: '现代无衬线', value: 'sans' },
  { label: '优雅衬线', value: 'serif' },
  { label: '极客等宽', value: 'mono' },
]

const textAlignOptions = [
  { label: '居中对齐', value: 'center' },
  { label: '左对齐', value: 'left' },
]

const buttonHoverOptions = [
  { label: '轻盈上浮', value: 'lift' },
  { label: '微微缩放', value: 'scale' },
  { label: '微光提亮', value: 'glow' },
  { label: '无悬停动效', value: 'none' },
]

const socialPlatformItems = Object.entries(SOCIAL_PLATFORM_META).map(([value, meta]) => ({
  label: meta.label,
  value: value as SocialPlatform,
  icon: meta.icon,
}))

const themeList = Object.values(CARD_THEMES)
const linkIconItems: Array<{ label: string, value: string }> = COMMON_LINK_ICONS.map(item => ({
  label: item.label,
  value: item.value,
}))
const brandLogoOptions: Array<{ label: string, value: string }> = [
  { label: '不使用横版 Logo（图标 + 标题）', value: '' },
  ...BRAND_LOGO_LIBRARY.map(entry => ({
    label: `内置横版 · ${entry.label}`,
    value: entry.id,
  })),
]

async function loadCards(preferSlug?: string, options: { preserveHistory?: boolean } = {}) {
  if (!activeDomain.value) {
    cards.value = []
    selectedOriginalSlug.value = null
    const empty = createEmptyCard()
    applyDraftWithoutRecording(empty)
    resetDraftHistory(empty)
    return
  }

  loading.value = true
  try {
    const res = await $fetch<{ cards: CardConfig[] }>(
      `/api/domains/${encodeURIComponent(activeDomain.value)}/cards`,
    )
    cards.value = res.cards

    const targetSlug = preferSlug ?? selectedOriginalSlug.value ?? res.cards[0]?.slug ?? null
    const found = targetSlug ? res.cards.find(c => c.slug === targetSlug) : null
    if (found) {
      selectCard(found, options)
    }
    else {
      startNewCard()
    }
  }
  catch (err) {
    toast.add({
      title: '加载卡片列表失败',
      description: extractErrorMessage(err),
      color: 'error',
    })
  }
  finally {
    loading.value = false
  }
}

watch(activeDomain, () => {
  selectedOriginalSlug.value = null
  loadCards()
}, { immediate: true })

function selectCard(card: CardConfig, options: { preserveHistory?: boolean } = {}) {
  selectedOriginalSlug.value = card.slug
  const cloned = JSON.parse(JSON.stringify(card)) as CardConfig
  cloned.theme = {
    ...createDefaultCardTheme(cloned.theme?.preset ?? 'minimal'),
    ...cloned.theme,
  }
  cloned.audioPreview = {
    url: cloned.audioPreview?.url,
    title: cloned.audioPreview?.title ?? '',
    artist: cloned.audioPreview?.artist ?? '',
  }
  cloned.i18n = resolveCardI18n(cloned.i18n)
  cloned.links = (cloned.links ?? []).map(link => ({
    ...link,
    brandLogo: link.brandLogo ?? '',
    logoUrl: link.logoUrl,
    actionText: link.actionText ?? '',
  }))
  applyDraftWithoutRecording(cloned)
  if (options.preserveHistory) {
    replaceDraftHistoryPresent(cloned)
  }
  else {
    resetDraftHistory(cloned)
  }
}

function startNewCard() {
  selectedOriginalSlug.value = null
  const empty = createEmptyCard()
  applyDraftWithoutRecording(empty)
  resetDraftHistory(empty)
  editorTab.value = 'basic'
}

function randomizeCardSlug() {
  commitHistoryNow()
  draft.value.slug = generateRandomSlug({
    length: 6,
    existing: cards.value
      .filter(c => c.slug !== selectedOriginalSlug.value)
      .map(c => c.slug),
  })
}

function addLink() {
  commitHistoryNow()
  const item: CardLinkItem = {
    id: `lnk_${Date.now().toString(36)}_${draft.value.links.length}`,
    title: '新链接按钮',
    subtitle: '',
    url: 'https://',
    icon: 'i-lucide-arrow-up-right',
    brandLogo: '',
    logoUrl: undefined,
    actionText: draft.value.theme.layout === 'smartlink' ? '播放' : '',
    badge: '',
    highlight: false,
    enabled: true,
  }
  draft.value.links.push(item)
}

function addBrandLink(entry: BrandLogoEntry) {
  commitHistoryNow()
  const item: CardLinkItem = {
    id: `lnk_${Date.now().toString(36)}_${draft.value.links.length}`,
    title: entry.label,
    subtitle: '',
    url: entry.defaultUrl,
    icon: entry.fallbackIcon,
    brandLogo: entry.id,
    logoUrl: undefined,
    actionText: entry.defaultActionText,
    badge: '',
    highlight: false,
    enabled: true,
  }
  draft.value.links.push(item)
}

function enableStandardMode() {
  commitHistoryNow()
  draft.value.renderMode = 'standard'
  if (draft.value.theme.layout === 'smartlink') {
    draft.value.theme.layout = 'centered'
  }
}

function enableSmartLinkMode() {
  commitHistoryNow()
  draft.value.renderMode = 'standard'
  draft.value.theme.layout = 'smartlink'
  draft.value.theme.backgroundType = 'cover-blur'
  draft.value.theme.avatarShape = 'rounded'
  if (draft.value.theme.preset === 'glass') {
    draft.value.theme.preset = 'minimal'
  }
}

function applySmartLinkStarter() {
  enableSmartLinkMode()
  if (!draft.value.title || draft.value.title === '新聚合卡片') {
    draft.value.title = '未命名发行页'
  }
  if (!draft.value.subtitle || draft.value.subtitle.startsWith('@')) {
    draft.value.subtitle = '选择收听平台'
  }
  const ts = Date.now().toString(36)
  const starterBrands = BRAND_LOGO_LIBRARY.filter(b => b.category === 'music' || b.id === 'youtube').slice(0, 7)
  draft.value.links = starterBrands.map((brand, idx) => ({
    id: `sl_${ts}_${idx + 1}`,
    title: brand.label,
    subtitle: '',
    url: brand.defaultUrl,
    icon: brand.fallbackIcon,
    brandLogo: brand.id,
    logoUrl: undefined,
    actionText: brand.defaultActionText,
    badge: '',
    highlight: false,
    enabled: true,
  }))
  toast.add({
    title: '已套用媒体发行页 (Smart Link) 模板',
    description: '已自动填入常用平台横版 Logo，补上封面图与音频试听直链即可预览完整效果。',
    color: 'success',
    icon: 'i-lucide-disc-3',
  })
}

function moveLink(index: number, delta: -1 | 1) {
  const next = index + delta
  if (next < 0 || next >= draft.value.links.length) return
  commitHistoryNow()
  const arr = [...draft.value.links]
  const [moved] = arr.splice(index, 1)
  arr.splice(next, 0, moved!)
  draft.value.links = arr
}

function removeLink(index: number) {
  commitHistoryNow()
  draft.value.links.splice(index, 1)
}

function addSocial() {
  commitHistoryNow()
  const item: CardSocialItem = {
    platform: 'github',
    url: 'https://',
    label: '',
  }
  draft.value.socials.push(item)
}

function removeSocial(index: number) {
  commitHistoryNow()
  draft.value.socials.splice(index, 1)
}

function setThemePreset(preset: CardThemePreset) {
  commitHistoryNow()
  draft.value.theme.preset = preset
}

function setBackgroundType(type: CardBackgroundType) {
  commitHistoryNow()
  draft.value.theme.backgroundType = type
  if (type === 'solid' && !draft.value.theme.backgroundColor) {
    draft.value.theme.backgroundColor = '#0f172a'
  }
  else if (type === 'gradient' && !draft.value.theme.backgroundGradient) {
    draft.value.theme.backgroundGradient = CARD_GRADIENT_PRESETS[0].css
  }
}

function applyGradientPreset(css: string) {
  commitHistoryNow()
  draft.value.theme.backgroundType = 'gradient'
  draft.value.theme.backgroundGradient = css
}

function appendCssSelector(selector: string) {
  commitHistoryNow()
  const current = (draft.value.theme.customCss || '').trimEnd()
  const snippet = `${selector} {\n  \n}`
  draft.value.theme.customCss = current ? `${current}\n\n${snippet}\n` : `${snippet}\n`
}

function resetThemeAppearance() {
  commitHistoryNow()
  const currentPreset = draft.value.theme.preset
  draft.value.theme = createDefaultCardTheme(currentPreset)
  toast.add({
    title: '已重置外观为当前预设默认样式',
    color: 'neutral',
  })
}

async function saveCard() {
  if (!activeDomain.value) return
  if (draft.value.renderMode === 'json-render' && jsonSpecError.value) {
    toast.add({
      title: 'json-render 布局 JSON 尚未通过校验',
      description: jsonSpecIssues.value[0]?.message || jsonSpecError.value,
      color: 'error',
    })
    editorTab.value = 'json'
    return
  }

  const parsed = cardInputSchema.safeParse(draft.value)
  if (!parsed.success) {
    toast.add({
      title: '卡片表单校验未通过',
      description: parsed.error.issues[0]?.message || '请检查必填项和链接格式',
      color: 'error',
    })
    return
  }

  saving.value = true
  try {
    const res = await $fetch<{ card: CardConfig }>(
      `/api/domains/${encodeURIComponent(activeDomain.value)}/cards/${encodeURIComponent(parsed.data.slug)}`,
      {
        method: 'PUT',
        body: {
          ...parsed.data,
          originalSlug: selectedOriginalSlug.value ?? undefined,
        },
      },
    )

    await refreshDomains()
    await loadCards(res.card.slug, { preserveHistory: true })
    toast.add({
      title: `卡片 "/${res.card.slug}" 已保存到 D1（待推送部署）`,
      description: '预览效果与构建预渲染一致，点击「立即一键部署」即可同步到边缘节点。',
      color: 'success',
      icon: 'i-lucide-check-circle',
      duration: 6500,
      actions: canPublishActiveDomain.value
        ? [{
            label: hasDirectDeploy.value ? '立即一键部署' : '立即发布上线',
            icon: 'i-lucide-rocket',
            color: 'primary',
            variant: 'solid',
            onClick: () => {
              void publishActiveDomain()
            },
          }]
        : undefined,
    })
  }
  catch (err) {
    toast.add({
      title: '保存卡片失败',
      description: extractErrorMessage(err),
      color: 'error',
    })
  }
  finally {
    saving.value = false
  }
}

async function deleteCurrentCard() {
  if (!activeDomain.value || !selectedOriginalSlug.value || !import.meta.client) return
  const slug = selectedOriginalSlug.value
  if (!window.confirm(`确定删除聚合卡片 "/${slug}" 吗？`)) return

  deleting.value = true
  try {
    await $fetch(`/api/domains/${encodeURIComponent(activeDomain.value)}/cards/${encodeURIComponent(slug)}`, {
      method: 'DELETE',
    })
    selectedOriginalSlug.value = null
    await refreshDomains()
    await loadCards()
    toast.add({ title: `已删除卡片 "/${slug}"`, color: 'success' })
  }
  catch (err) {
    toast.add({
      title: '删除失败',
      description: extractErrorMessage(err),
      color: 'error',
    })
  }
  finally {
    deleting.value = false
  }
}
</script>

<template>
  <UDashboardPanel id="admin-cards">
    <template #header>
      <UDashboardNavbar :title="t('cards.title')">
        <template #leading>
          <UDashboardSidebarCollapse />
        </template>

        <template #right>
          <div class="flex items-center gap-2">
            <div class="inline-flex items-center rounded-lg border border-default bg-default/60 p-0.5">
              <UButton
                :label="undoCount > 0 ? `${t('common.undo')} (${undoCount})` : t('common.undo')"
                icon="i-lucide-undo-2"
                color="neutral"
                variant="ghost"
                size="xs"
                :disabled="!activeDomain || !canUndo"
                title="Ctrl/⌘ + Z"
                @click="undoDraft"
              />
              <span class="mx-0.5 h-3.5 w-px bg-default" aria-hidden="true" />
              <UButton
                icon="i-lucide-redo-2"
                color="neutral"
                variant="ghost"
                size="xs"
                :aria-label="t('common.redo')"
                :disabled="!activeDomain || !canRedo"
                :title="redoCount > 0 ? `${t('common.redo')} (${redoCount} · Ctrl/⌘ + Shift + Z)` : `${t('common.redo')} (Ctrl/⌘ + Shift + Z)`"
                @click="redoDraft"
              />
            </div>
            <UButton
              :label="t('cards.aiPrompt')"
              icon="i-lucide-sparkles"
              color="primary"
              variant="soft"
              size="sm"
              :disabled="!activeDomain"
              @click="openPromptModal()"
            />
            <UButton
              :label="t('cards.fullPreview')"
              icon="i-lucide-maximize-2"
              color="neutral"
              variant="outline"
              size="sm"
              :disabled="!activeDomain"
              @click="cardPreviewModalOpen = true"
            />
            <UButton
              :label="t('cards.newCard')"
              icon="i-lucide-plus"
              color="neutral"
              variant="outline"
              size="sm"
              :disabled="!activeDomain"
              @click="startNewCard"
            />
            <UButton
              v-if="selectedOriginalSlug"
              :label="t('common.delete')"
              icon="i-lucide-trash-2"
              color="error"
              variant="soft"
              size="sm"
              :loading="deleting"
              @click="deleteCurrentCard"
            />
            <UButton
              :label="t('common.saveD1')"
              icon="i-lucide-save"
              color="primary"
              size="sm"
              :loading="saving"
              :disabled="!activeDomain"
              @click="saveCard"
            />
            <UButton
              v-if="activeDomainItem?.hasUnpublishedChanges"
              :label="t('common.publishChanges')"
              icon="i-lucide-rocket"
              color="neutral"
              variant="outline"
              size="sm"
              :loading="publishing"
              :disabled="!canPublishActiveDomain"
              @click="publishActiveDomain"
            />
          </div>
        </template>
      </UDashboardNavbar>
    </template>

    <template #body>
      <div class="p-6">
        <UAlert
          v-if="!activeDomain"
          color="warning"
          variant="subtle"
          icon="i-lucide-globe"
          title="请先在「域名与 Hook」中添加或选择一个管理域名"
        />

        <div v-else class="grid gap-6 xl:grid-cols-[240px_minmax(0,1fr)_380px]">
          <!-- Column 1: Card List -->
          <aside class="space-y-3">
            <div class="flex items-center justify-between">
              <h2 class="text-xs font-semibold uppercase tracking-wider text-muted">
                当前域名卡片 ({{ cards.length }})
              </h2>
              <UButton
                icon="i-lucide-refresh-cw"
                color="neutral"
                variant="ghost"
                size="xs"
                :loading="loading"
                @click="loadCards()"
              />
            </div>

            <div class="space-y-1.5">
              <button
                v-for="card in cards"
                :key="card.slug"
                type="button"
                class="flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition-colors"
                :class="selectedOriginalSlug === card.slug
                  ? 'border-primary bg-primary/5 text-highlighted'
                  : 'border-default bg-elevated hover:bg-muted/60 text-default'"
                @click="selectCard(card)"
              >
                <div class="min-w-0">
                  <p class="truncate text-sm font-medium">
                    {{ card.title }}
                  </p>
                  <p class="truncate font-mono text-xs text-muted">
                    /{{ card.slug }}
                  </p>
                </div>
                <div class="flex shrink-0 items-center gap-1">
                  <UBadge
                    v-if="card.renderMode === 'json-render'"
                    color="primary"
                    variant="subtle"
                    size="xs"
                    label="JSON"
                  />
                  <UBadge
                    :color="card.enabled ? 'success' : 'neutral'"
                    variant="soft"
                    size="xs"
                    :label="card.enabled ? '上线' : '草稿'"
                  />
                </div>
              </button>

              <button
                v-if="!selectedOriginalSlug"
                type="button"
                class="flex w-full items-center gap-2 rounded-xl border border-dashed border-primary bg-primary/5 px-3.5 py-2.5 text-left text-xs font-medium text-primary"
              >
                <UIcon name="i-lucide-sparkles" class="size-4" />
                正在编辑新建卡片
              </button>
            </div>
          </aside>

          <!-- Column 2: Structured Editor -->
          <section class="min-w-0 rounded-2xl border border-default bg-elevated">
            <div class="border-b border-muted px-4 py-3">
              <UTabs
                v-model="editorTab"
                :items="editorTabs"
                :content="false"
                size="sm"
              />
            </div>

            <div class="space-y-5 p-5">
              <!-- Basic Info -->
              <template v-if="editorTab === 'basic'">
                <div class="space-y-3 rounded-xl border border-muted bg-default p-3.5">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p class="text-xs font-semibold text-highlighted">
                        页面模板与渲染引擎
                      </p>
                      <p class="text-xs text-muted">
                        三种形态均纯静态编译分发，公开访问 0 Worker 额度。
                      </p>
                    </div>
                    <div class="flex flex-wrap items-center gap-1.5">
                      <UButton
                        type="button"
                        label="标准名片"
                        icon="i-lucide-list"
                        size="xs"
                        :color="draft.renderMode === 'standard' && draft.theme.layout !== 'smartlink' ? 'primary' : 'neutral'"
                        :variant="draft.renderMode === 'standard' && draft.theme.layout !== 'smartlink' ? 'solid' : 'outline'"
                        @click="enableStandardMode()"
                      />
                      <UButton
                        type="button"
                        label="媒体发行页 (Smart Link)"
                        icon="i-lucide-disc-3"
                        size="xs"
                        :color="draft.renderMode === 'standard' && draft.theme.layout === 'smartlink' ? 'primary' : 'neutral'"
                        :variant="draft.renderMode === 'standard' && draft.theme.layout === 'smartlink' ? 'solid' : 'outline'"
                        @click="enableSmartLinkMode()"
                      />
                      <UButton
                        type="button"
                        label="json-render 自由布局"
                        icon="i-lucide-blocks"
                        size="xs"
                        :color="draft.renderMode === 'json-render' ? 'primary' : 'neutral'"
                        :variant="draft.renderMode === 'json-render' ? 'solid' : 'outline'"
                        @click="setRenderMode('json-render')"
                      />
                    </div>
                  </div>

                  <div class="flex flex-wrap items-center justify-between gap-2 border-t border-muted/70 pt-2.5">
                    <span class="text-[11px] text-muted">
                      想快速搭建音乐 / 播客 / 媒体发行页（封面高斯模糊背景 + 音频试听 + 横版品牌服务列表）？
                    </span>
                    <UButton
                      type="button"
                      label="一键套用媒体发行页模板"
                      icon="i-lucide-sparkles"
                      color="primary"
                      variant="soft"
                      size="xs"
                      @click="applySmartLinkStarter"
                    />
                  </div>
                </div>

                <div class="grid gap-4 sm:grid-cols-2">
                  <UFormField
                    label="路径 Slug"
                    required
                    :description="`访问路径：https://${activeDomain}/${draft.slug || 'your-slug'}`"
                  >
                    <div class="flex items-center gap-2">
                      <UInput
                        v-model="draft.slug"
                        placeholder="links"
                        class="flex-1 font-mono"
                      />
                      <UButton
                        type="button"
                        label="随机"
                        icon="i-lucide-shuffle"
                        color="neutral"
                        variant="outline"
                        size="md"
                        @click="randomizeCardSlug"
                      />
                    </div>
                  </UFormField>

                  <UFormField label="页面状态" description="关闭后不会预渲染为静态页">
                    <div class="flex h-9 items-center gap-2">
                      <USwitch v-model="draft.enabled" />
                      <span class="text-sm text-default">{{ draft.enabled ? '已启用预渲染' : '仅草稿保存' }}</span>
                    </div>
                  </UFormField>
                </div>

                <div class="grid gap-4 sm:grid-cols-2">
                  <UFormField
                    :label="draft.theme.layout === 'smartlink' ? '展示标题（支持换行：艺人 / 作品 / 版本）' : '展示标题'"
                    required
                  >
                    <UTextarea
                      v-if="draft.theme.layout === 'smartlink'"
                      v-model="draft.title"
                      :rows="3"
                      placeholder="艺人或作者名&#10;作品标题&#10;版本说明（可选）"
                      class="w-full"
                    />
                    <UInput v-else v-model="draft.title" placeholder="我的个人主页" class="w-full" />
                  </UFormField>
                  <UFormField label="认证徽章" hint="可选">
                    <UInput v-model="draft.badge" placeholder="Official / Creator" class="w-full" />
                  </UFormField>
                </div>

                <div class="grid gap-4 sm:grid-cols-2">
                  <UFormField
                    :label="draft.theme.layout === 'smartlink' ? '引导副标题' : '副标题 / Handle'"
                    hint="可选"
                  >
                    <UInput
                      v-model="draft.subtitle"
                      :placeholder="draft.theme.layout === 'smartlink' ? '选择收听平台' : '@handle'"
                      class="w-full"
                    />
                  </UFormField>
                  <UFormField
                    :label="draft.theme.layout === 'smartlink' ? '专辑 / 作品封面图 URL' : '头像图片 URL'"
                    :hint="draft.theme.layout === 'smartlink' ? '将自动生成全屏高斯模糊氛围背景' : '可选，留空自动用首字母'"
                  >
                    <UInput v-model="draft.avatarUrl" placeholder="https://..." class="w-full font-mono" />
                  </UFormField>
                </div>

                <!-- Inline Audio Preview Player Config (Smart Link) -->
                <div class="space-y-3 rounded-xl border border-muted bg-default p-4">
                  <div class="flex items-center justify-between gap-2">
                    <div class="flex items-center gap-2">
                      <UIcon name="i-lucide-headphones" class="size-4 text-primary" />
                      <span class="text-xs font-semibold text-highlighted">封面内置音频试听播放器</span>
                    </div>
                    <UBadge
                      :color="audioPreviewUrl ? 'success' : 'neutral'"
                      variant="soft"
                      size="xs"
                      :label="audioPreviewUrl ? '已启用试听' : '可选'"
                    />
                  </div>
                  <p class="text-[11px] leading-relaxed text-muted">
                    在「媒体发行页 (Smart Link)」模式下，填入 MP3 / M4A / OGG 音频直链即可在封面上显示播放/暂停按钮、顶部进度条、曲目标签与实时计时器（纯静态 HTML5 Audio，0 Worker 额度）。
                  </p>
                  <UFormField label="音频试听直链 URL" hint="支持 https:// 或站内路径">
                    <UInput
                      v-model="audioPreviewUrl"
                      placeholder="https://cdn.example.com/preview.mp3"
                      class="w-full font-mono text-xs"
                    />
                  </UFormField>
                  <div class="grid gap-3 sm:grid-cols-2">
                    <UFormField label="左上角艺人名" hint="可选">
                      <UInput v-model="audioPreviewArtist" placeholder="艺人 / 创作者" size="sm" class="w-full" />
                    </UFormField>
                    <UFormField label="左上角曲目名" hint="可选">
                      <UInput v-model="audioPreviewTitle" placeholder="曲目 / 节目标题" size="sm" class="w-full" />
                    </UFormField>
                  </div>
                </div>

                <UFormField label="个人简介 / 欢迎语" hint="可选">
                  <UTextarea v-model="draft.bio" :rows="2" placeholder="简短介绍这个聚合页的内容..." class="w-full" />
                </UFormField>

                <UFormField label="底部页脚 / 声明文案" hint="支持换行，可选">
                  <UTextarea
                    v-model="draft.footerText"
                    :rows="2"
                    placeholder="This page may contain affiliate links.&#10;Powered by ..."
                    class="w-full"
                  />
                </UFormField>
              </template>

              <!-- json-render Freeform Layout Editor -->
              <template v-else-if="editorTab === 'json'">
                <div class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-muted bg-default p-3.5">
                  <div class="space-y-0.5">
                    <div class="flex items-center gap-2">
                      <span class="text-sm font-semibold text-highlighted">json-render 自由布局</span>
                      <UBadge
                        :color="draft.renderMode === 'json-render' ? 'primary' : 'neutral'"
                        variant="soft"
                        size="xs"
                        :label="draft.renderMode === 'json-render' ? '当前生效' : '未启用（当前为标准模式）'"
                      />
                    </div>
                    <p class="text-xs text-muted">
                      由 @json-render/vue 与受控 Zod Catalog 驱动，自动继承当前主题配色与点击埋点；也支持通过远程 MCP（/api/mcp）让 AI 代理直接生成。
                    </p>
                  </div>
                  <div class="flex items-center gap-1.5">
                    <UButton
                      v-if="draft.renderMode !== 'json-render'"
                      type="button"
                      label="切换为自由布局"
                      icon="i-lucide-sparkles"
                      color="primary"
                      size="xs"
                      @click="setRenderMode('json-render')"
                    />
                    <UButton
                      v-else
                      type="button"
                      label="切回标准模式"
                      icon="i-lucide-rotate-ccw"
                      color="neutral"
                      variant="outline"
                      size="xs"
                      @click="setRenderMode('standard')"
                    />
                  </div>
                </div>

                <!-- No-MCP AI Prompt Copy Assistant -->
                <div class="space-y-3 rounded-xl border border-primary/25 bg-primary/5 p-3.5">
                  <div class="flex flex-wrap items-start justify-between gap-2">
                    <div class="space-y-0.5">
                      <div class="flex items-center gap-1.5">
                        <UIcon name="i-lucide-sparkles" class="size-4 text-primary" />
                        <span class="text-xs font-semibold text-highlighted">无 MCP · AI 提示词一键复制</span>
                      </div>
                      <p class="text-[11px] leading-relaxed text-muted">
                        无需接入 MCP 或配置 API Key：复制提示词发给任意 AI（ChatGPT / Claude / Gemini / DeepSeek），把回复直接粘贴回来即可自动提取并渲染。
                      </p>
                    </div>
                    <UButton
                      type="button"
                      :label="showPromptPreview ? '收起提示词预览' : '预览提示词'"
                      :icon="showPromptPreview ? 'i-lucide-chevron-up' : 'i-lucide-eye'"
                      color="neutral"
                      variant="ghost"
                      size="xs"
                      @click="showPromptPreview = !showPromptPreview"
                    />
                  </div>

                  <UInput
                    v-model="aiGoalInput"
                    size="sm"
                    placeholder="可选：写一句你的需求（如：独立开发者 Bento 主页，2 个数据卡 + 4 个项目格子 + 一键复制微信号）"
                    class="w-full"
                  />

                  <div class="flex flex-wrap items-center gap-2">
                    <UButton
                      type="button"
                      label="复制新建提示词"
                      icon="i-lucide-copy"
                      color="primary"
                      size="xs"
                      @click="copyAiPrompt('create')"
                    />
                    <UButton
                      type="button"
                      label="复制改稿提示词（含当前卡片）"
                      icon="i-lucide-wand-sparkles"
                      color="primary"
                      variant="soft"
                      size="xs"
                      @click="copyAiPrompt('refine')"
                    />
                    <UButton
                      type="button"
                      label="复制 System / Skill 规范"
                      icon="i-lucide-file-text"
                      color="neutral"
                      variant="outline"
                      size="xs"
                      @click="copyAiPrompt('system')"
                    />
                    <UButton
                      type="button"
                      label="复制 Skill Raw 链接"
                      icon="i-lucide-link"
                      color="neutral"
                      variant="outline"
                      size="xs"
                      @click="copySkillRawUrl"
                    />
                    <UButton
                      type="button"
                      label="智能粘贴 AI 结果"
                      icon="i-lucide-clipboard-paste"
                      color="success"
                      variant="soft"
                      size="xs"
                      @click="pasteAiOutputFromClipboard"
                    />
                  </div>

                  <div v-if="showPromptPreview" class="space-y-2 border-t border-primary/15 pt-2.5">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                      <div class="flex items-center gap-1">
                        <UButton
                          type="button"
                          label="新建版"
                          size="xs"
                          :color="aiPromptPreviewMode === 'create' ? 'primary' : 'neutral'"
                          :variant="aiPromptPreviewMode === 'create' ? 'solid' : 'ghost'"
                          @click="aiPromptPreviewMode = 'create'"
                        />
                        <UButton
                          type="button"
                          label="改稿版"
                          size="xs"
                          :color="aiPromptPreviewMode === 'refine' ? 'primary' : 'neutral'"
                          :variant="aiPromptPreviewMode === 'refine' ? 'solid' : 'ghost'"
                          @click="aiPromptPreviewMode = 'refine'"
                        />
                        <UButton
                          type="button"
                          label="System 规范"
                          size="xs"
                          :color="aiPromptPreviewMode === 'system' ? 'primary' : 'neutral'"
                          :variant="aiPromptPreviewMode === 'system' ? 'solid' : 'ghost'"
                          @click="aiPromptPreviewMode = 'system'"
                        />
                      </div>
                      <span class="text-[11px] text-muted">
                        约 {{ previewAiPromptText.length }} 字符 · 也可在项目 `.agents/skills/redirector-card-json-render/SKILL.md` 复用
                      </span>
                    </div>
                    <UTextarea
                      :model-value="previewAiPromptText"
                      :rows="8"
                      readonly
                      class="w-full font-mono text-[11px]"
                    />
                  </div>
                </div>

                <!-- Starter Presets -->
                <div class="space-y-2">
                  <div class="flex items-center justify-between gap-2">
                    <p class="text-xs font-semibold uppercase tracking-wider text-muted">
                      快速套用预设模板
                    </p>
                    <UButton
                      type="button"
                      label="从当前标准表单生成 JSON"
                      icon="i-lucide-wand-sparkles"
                      color="neutral"
                      variant="ghost"
                      size="xs"
                      @click="convertStandardToJsonSpec"
                    />
                  </div>
                  <div class="grid gap-2.5 sm:grid-cols-3">
                    <button
                      v-for="preset in CARD_JSON_PRESETS"
                      :key="preset.id"
                      type="button"
                      class="flex flex-col gap-1.5 rounded-xl border border-default bg-default p-3 text-left transition-colors hover:border-primary hover:bg-primary/5"
                      @click="applyJsonPreset(preset.id)"
                    >
                      <div class="flex items-center gap-2 text-highlighted">
                        <UIcon :name="preset.icon" class="size-4 text-primary" />
                        <span class="text-xs font-semibold">{{ preset.name }}</span>
                      </div>
                      <p class="text-[11px] leading-relaxed text-muted">
                        {{ preset.description }}
                      </p>
                    </button>
                  </div>
                </div>

                <!-- Toolbar + Validation Badge -->
                <div class="space-y-2">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="flex items-center gap-2">
                      <span class="text-xs font-medium text-highlighted">JSON Spec</span>
                      <UBadge
                        v-if="!jsonSpecError && draft.jsonSpec"
                        color="success"
                        variant="soft"
                        size="xs"
                        :label="`校验通过 · ${jsonElementCount} 个组件`"
                      />
                      <UBadge
                        v-else-if="jsonSpecError"
                        color="error"
                        variant="soft"
                        size="xs"
                        :label="jsonSpecError"
                      />
                    </div>
                    <div class="flex flex-wrap items-center gap-1.5">
                      <UButton
                        type="button"
                        label="格式化"
                        icon="i-lucide-braces"
                        color="neutral"
                        variant="outline"
                        size="xs"
                        @click="formatJsonSpec"
                      />
                      <UButton
                        type="button"
                        label="智能提取 / 修复"
                        icon="i-lucide-wrench"
                        color="neutral"
                        variant="outline"
                        size="xs"
                        @click="autoFixJsonSpec"
                      />
                    </div>
                  </div>

                  <UTextarea
                    :model-value="jsonSpecText"
                    :rows="16"
                    placeholder='可直接粘贴 AI 输出的 ```json 代码块、纯 JSON Spec 或 JSONL Patch，再点「智能提取 / 修复」自动解析'
                    class="w-full font-mono text-xs"
                    @update:model-value="handleJsonSpecTextInput"
                  />

                  <UAlert
                    v-if="jsonSpecError"
                    color="error"
                    variant="subtle"
                    icon="i-lucide-alert-circle"
                    :title="jsonSpecError"
                  >
                    <template v-if="jsonSpecIssues.length > 0" #description>
                      <ul class="mt-1 list-disc space-y-0.5 pl-4 text-xs">
                        <li
                          v-for="(issue, idx) in jsonSpecIssues.slice(0, 5)"
                          :key="idx"
                        >
                          {{ issue.path ? `${issue.path}: ` : '' }}{{ issue.message }}
                        </li>
                      </ul>
                    </template>
                  </UAlert>
                </div>

                <!-- Catalog Quick Reference -->
                <div class="rounded-xl border border-muted bg-default">
                  <button
                    type="button"
                    class="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs font-medium text-highlighted"
                    @click="showCatalogDocs = !showCatalogDocs"
                  >
                    <span class="flex items-center gap-2">
                      <UIcon name="i-lucide-book-open" class="size-3.5 text-primary" />
                      受控组件白名单速查（{{ CARD_CATALOG_REFERENCE.components.length }} 个组件 · {{ CARD_CATALOG_REFERENCE.actions.length }} 个动作）
                    </span>
                    <UIcon
                      :name="showCatalogDocs ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'"
                      class="size-4 text-muted"
                    />
                  </button>
                  <div v-if="showCatalogDocs" class="border-t border-muted p-3.5 space-y-3">
                    <div class="grid gap-2 sm:grid-cols-2">
                      <div
                        v-for="comp in CARD_CATALOG_REFERENCE.components"
                        :key="comp.name"
                        class="rounded-lg border border-default/70 bg-elevated p-2.5"
                      >
                        <div class="flex items-center justify-between gap-1">
                          <code class="text-xs font-semibold text-primary">{{ comp.name }}</code>
                          <UBadge
                            v-if="comp.hasChildren"
                            color="neutral"
                            variant="subtle"
                            size="xs"
                            label="容器"
                          />
                        </div>
                        <p class="mt-1 text-[11px] leading-snug text-muted">
                          {{ comp.description }}
                        </p>
                      </div>
                    </div>
                    <div class="space-y-1">
                      <p class="text-[11px] font-semibold uppercase tracking-wider text-muted">
                        支持动作 (element.on.press)
                      </p>
                      <div class="flex flex-wrap gap-2">
                        <span
                          v-for="act in CARD_CATALOG_REFERENCE.actions"
                          :key="act.name"
                          class="rounded-md border border-default px-2 py-1 text-[11px] text-muted"
                        >
                          <code class="font-semibold text-highlighted">{{ act.name }}</code> — {{ act.description }}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </template>

              <!-- Links Editor -->
              <template v-else-if="editorTab === 'links'">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <p class="text-xs text-muted">
                    卡片主体链接或音乐平台列表，支持自定义右侧按钮文案（如「播放」「下载」「Join」）与品牌 Logo。
                  </p>
                  <UButton
                    label="添加链接"
                    icon="i-lucide-plus"
                    size="xs"
                    @click="addLink"
                  />
                </div>

                <!-- Quick-add Self-Maintained Horizontal Brand Wordmark Logos -->
                <div class="space-y-2 rounded-xl border border-muted bg-default p-3">
                  <div class="flex flex-wrap items-center justify-between gap-1">
                    <p class="text-[11px] font-semibold text-highlighted">
                      内置横版品牌 Logo 库（点击直接添加 · 纯内联 SVG 零外链）
                    </p>
                    <span class="text-[10px] text-muted">
                      共 {{ BRAND_LOGO_LIBRARY.length }} 款 · 自动适配浅色/暗色主题
                    </span>
                  </div>
                  <div class="flex flex-wrap gap-1.5">
                    <button
                      v-for="entry in BRAND_LOGO_LIBRARY"
                      :key="entry.id"
                      type="button"
                      :title="`添加 ${entry.label} 横版 Logo`"
                      class="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-800 shadow-2xs transition-all hover:-translate-y-0.5 hover:border-primary hover:shadow-xs dark:border-zinc-700"
                      @click="addBrandLink(entry)"
                    >
                      <UIcon name="i-lucide-plus" class="size-3 shrink-0 text-zinc-400" />
                      <span
                        class="admin-brand-chip-svg inline-flex h-4 items-center"
                        v-html="renderBrandLogoSvg(entry.id, false)"
                      />
                    </button>
                  </div>
                </div>

                <div v-if="draft.links.length === 0" class="rounded-xl border border-dashed border-default p-6 text-center text-sm text-muted">
                  暂无链接按钮，点击右上角「添加链接」或上方内置品牌 Logo 快捷添加。
                </div>

                <div v-else class="space-y-3">
                  <div
                    v-for="(link, index) in draft.links"
                    :key="link.id"
                    class="rounded-xl border border-muted bg-default p-4 space-y-3"
                  >
                    <div class="flex items-center justify-between gap-2">
                      <div class="flex items-center gap-2 min-w-0">
                        <span class="font-mono text-xs text-muted">#{{ index + 1 }}</span>
                        <span
                          v-if="!link.logoUrl && link.brandLogo && renderBrandLogoSvg(link.brandLogo, false)"
                          class="admin-brand-chip-svg inline-flex h-5 items-center rounded-md border border-zinc-200 bg-white px-2 py-0.5"
                          v-html="renderBrandLogoSvg(link.brandLogo, false)"
                        />
                      </div>
                      <div class="flex items-center gap-1">
                        <UButton
                          icon="i-lucide-arrow-up"
                          color="neutral"
                          variant="ghost"
                          size="xs"
                          :disabled="index === 0"
                          @click="moveLink(index, -1)"
                        />
                        <UButton
                          icon="i-lucide-arrow-down"
                          color="neutral"
                          variant="ghost"
                          size="xs"
                          :disabled="index === draft.links.length - 1"
                          @click="moveLink(index, 1)"
                        />
                        <USwitch v-model="link.enabled" size="xs" />
                        <UButton
                          icon="i-lucide-trash-2"
                          color="error"
                          variant="ghost"
                          size="xs"
                          @click="removeLink(index)"
                        />
                      </div>
                    </div>

                    <div class="grid gap-3 sm:grid-cols-2">
                      <UInput v-model="link.title" placeholder="平台 / 按钮标题（如 Spotify）" size="sm" />
                      <UInput v-model="link.actionText" placeholder="右侧按钮文案（如 播放 / 下载 / Join，可选）" size="sm" />
                    </div>

                    <UInput v-model="link.url" placeholder="https://... 或站内短链 /gh" size="sm" class="w-full font-mono" />

                    <div class="grid gap-3 sm:grid-cols-2">
                      <USelect
                        v-model="link.brandLogo"
                        :items="brandLogoOptions"
                        value-key="value"
                        label-key="label"
                        size="sm"
                      />
                      <UInput
                        v-model="link.logoUrl"
                        placeholder="自定义 Logo 图片 URL（优先级最高，覆盖内置 Logo）"
                        size="sm"
                        class="font-mono"
                      />
                    </div>

                    <div class="grid gap-3 sm:grid-cols-2">
                      <UInput v-model="link.subtitle" placeholder="副标题说明（可选）" size="sm" />
                      <UInput v-model="link.badge" placeholder="角标如 NEW / HOT（可选）" size="sm" />
                    </div>

                    <div class="grid gap-3 sm:grid-cols-2">
                      <USelect
                        v-model="link.icon"
                        :items="linkIconItems"
                        value-key="value"
                        label-key="label"
                        size="sm"
                      />
                      <div class="flex items-center">
                        <UCheckbox v-model="link.highlight" label="高亮主推按钮" />
                      </div>
                    </div>
                  </div>
                </div>
              </template>

              <!-- Socials Editor -->
              <template v-else-if="editorTab === 'socials'">
                <div class="flex items-center justify-between">
                  <p class="text-xs text-muted">
                    显示在头像下方的快捷社交图标栏（最多 12 个）。
                  </p>
                  <UButton
                    label="添加社交图标"
                    icon="i-lucide-plus"
                    size="xs"
                    @click="addSocial"
                  />
                </div>

                <div v-if="draft.socials.length === 0" class="rounded-xl border border-dashed border-default p-6 text-center text-sm text-muted">
                  暂无社交图标。
                </div>

                <div v-else class="space-y-2.5">
                  <div
                    v-for="(social, idx) in draft.socials"
                    :key="idx"
                    class="grid items-center gap-2 rounded-xl border border-muted bg-default p-3 sm:grid-cols-[140px_1fr_110px_auto]"
                  >
                    <USelect
                      v-model="social.platform"
                      :items="socialPlatformItems"
                      value-key="value"
                      label-key="label"
                      size="sm"
                    />
                    <UInput v-model="social.url" placeholder="https://... 或 mailto:..." size="sm" class="font-mono" />
                    <UInput v-model="social.label" placeholder="提示文案" size="sm" />
                    <UButton
                      icon="i-lucide-trash-2"
                      color="error"
                      variant="ghost"
                      size="xs"
                      @click="removeSocial(idx)"
                    />
                  </div>
                </div>
              </template>

              <!-- Theme Editor -->
              <template v-else-if="editorTab === 'theme'">
                <div class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-muted bg-default px-3.5 py-2.5">
                  <div>
                    <p class="text-xs font-semibold text-highlighted">
                      深度外观样式定制
                    </p>
                    <p class="text-[11px] text-muted">
                      所有背景、材质、排版与自定义 CSS 均会纯静态编译，右侧实时预览与一键直传发布效果完全一致。
                    </p>
                  </div>
                  <UButton
                    type="button"
                    label="重置为预设默认"
                    icon="i-lucide-rotate-ccw"
                    color="neutral"
                    variant="outline"
                    size="xs"
                    @click="resetThemeAppearance"
                  />
                </div>

                <!-- 1. Base Palette & Accent -->
                <div class="space-y-3 rounded-xl border border-muted bg-default p-4">
                  <div class="flex items-center justify-between">
                    <p class="text-xs font-semibold uppercase tracking-wider text-muted">
                      1. 基础配色与强调色
                    </p>
                    <span class="text-[11px] text-muted">决定浅色 / 深色文字与默认按钮质感</span>
                  </div>

                  <div class="grid gap-2.5 sm:grid-cols-2">
                    <button
                      v-for="preset in themeList"
                      :key="preset.id"
                      type="button"
                      class="flex items-center gap-3 rounded-xl border p-3 text-left transition-all"
                      :class="draft.theme.preset === preset.id
                        ? 'border-primary ring-2 ring-primary/20 bg-primary/5'
                        : 'border-default bg-elevated hover:border-accented'"
                      @click="setThemePreset(preset.id)"
                    >
                      <span
                        class="flex size-10 shrink-0 items-center justify-center rounded-lg border border-black/10 p-1.5 shadow-xs"
                        :style="{ background: CARD_THEME_PALETTES[preset.id].pageBg }"
                      >
                        <span
                          class="flex size-full flex-col items-center justify-center gap-1 rounded-[5px] border px-1"
                          :style="{
                            background: CARD_THEME_PALETTES[preset.id].cardBg,
                            borderColor: CARD_THEME_PALETTES[preset.id].cardBorder,
                          }"
                        >
                          <span
                            class="h-1.5 w-full rounded-full"
                            :style="{ background: CARD_THEME_PALETTES[preset.id].hlBg }"
                          />
                        </span>
                      </span>
                      <div class="min-w-0">
                        <p class="text-sm font-medium text-highlighted">
                          {{ preset.label }}
                        </p>
                        <p class="truncate text-xs text-muted">
                          {{ preset.description }}
                        </p>
                      </div>
                    </button>
                  </div>

                  <UFormField label="自定义高亮强调色 (Accent Color)" hint="用于高亮主推按钮与默认头像底色，留空使用预设色">
                    <div class="flex items-center gap-2">
                      <input
                        type="color"
                        :value="draft.theme.accentColor || CARD_THEMES[draft.theme.preset]?.defaultAccent || '#6366f1'"
                        class="h-9 w-11 shrink-0 cursor-pointer rounded-lg border border-default bg-transparent p-1"
                        @input="draft.theme.accentColor = ($event.target as HTMLInputElement).value"
                      >
                      <UInput
                        v-model="draft.theme.accentColor"
                        placeholder="#6366f1"
                        class="flex-1 font-mono"
                      />
                      <UButton
                        v-if="draft.theme.accentColor"
                        type="button"
                        label="清空"
                        color="neutral"
                        variant="ghost"
                        size="xs"
                        @click="draft.theme.accentColor = undefined"
                      />
                    </div>
                  </UFormField>
                </div>

                <!-- 2. Page Background & Texture -->
                <div class="space-y-4 rounded-xl border border-muted bg-default p-4">
                  <p class="text-xs font-semibold uppercase tracking-wider text-muted">
                    2. 页面背景与纹理
                  </p>

                  <div class="grid grid-cols-2 gap-2 sm:grid-cols-5">
                    <UButton
                      v-for="opt in backgroundTypeOptions"
                      :key="opt.value"
                      type="button"
                      :label="opt.label"
                      :icon="opt.icon"
                      size="xs"
                      block
                      :color="draft.theme.backgroundType === opt.value ? 'primary' : 'neutral'"
                      :variant="draft.theme.backgroundType === opt.value ? 'solid' : 'outline'"
                      @click="setBackgroundType(opt.value)"
                    />
                  </div>

                  <p
                    v-if="draft.theme.backgroundType === 'cover-blur'"
                    class="rounded-lg border border-muted bg-elevated px-3 py-2 text-xs text-muted"
                  >
                    将自动提取封面/头像图（含 json-render 的 MediaHero 封面）生成全屏高斯模糊氛围背景；如尚未填写封面图则回退当前预设背景。
                  </p>

                  <UFormField
                    v-if="draft.theme.backgroundType === 'solid'"
                    label="纯色背景值"
                  >
                    <div class="flex items-center gap-2">
                      <input
                        type="color"
                        :value="draft.theme.backgroundColor || '#0f172a'"
                        class="h-9 w-11 shrink-0 cursor-pointer rounded-lg border border-default bg-transparent p-1"
                        @input="draft.theme.backgroundColor = ($event.target as HTMLInputElement).value"
                      >
                      <UInput
                        v-model="draft.theme.backgroundColor"
                        placeholder="#0f172a"
                        class="flex-1 font-mono"
                      />
                    </div>
                  </UFormField>

                  <div v-else-if="draft.theme.backgroundType === 'gradient'" class="space-y-3">
                    <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      <button
                        v-for="grad in CARD_GRADIENT_PRESETS"
                        :key="grad.id"
                        type="button"
                        class="group flex flex-col gap-1 rounded-xl border p-1.5 text-left transition-all"
                        :class="draft.theme.backgroundGradient === grad.css
                          ? 'border-primary ring-2 ring-primary/20'
                          : 'border-default hover:border-accented'"
                        @click="applyGradientPreset(grad.css)"
                      >
                        <span
                          class="h-9 w-full rounded-lg border border-black/10"
                          :style="{ backgroundImage: grad.css }"
                        />
                        <span class="truncate px-0.5 text-[11px] font-medium text-default">
                          {{ grad.label }}
                        </span>
                      </button>
                    </div>

                    <UFormField label="自定义 CSS 渐变表达式" hint="支持 linear / radial / conic-gradient">
                      <UInput
                        v-model="draft.theme.backgroundGradient"
                        placeholder="linear-gradient(135deg, #09090b 0%, #312e81 100%)"
                        class="w-full font-mono text-xs"
                      />
                    </UFormField>
                  </div>

                  <div v-else-if="draft.theme.backgroundType === 'image'" class="space-y-3">
                    <UFormField label="背景图片 URL" hint="支持 https:// 或站内路径">
                      <UInput
                        v-model="draft.theme.backgroundImageUrl"
                        placeholder="https://images.unsplash.com/..."
                        class="w-full font-mono"
                      />
                    </UFormField>

                    <div class="grid gap-4 sm:grid-cols-2">
                      <UFormField :label="`暗色遮罩透明度：${draft.theme.backgroundOverlayOpacity ?? 35}%`" description="提升卡片与文字可读性">
                        <input
                          v-model.number="draft.theme.backgroundOverlayOpacity"
                          type="range"
                          min="0"
                          max="90"
                          step="5"
                          class="w-full accent-primary"
                        >
                      </UFormField>

                      <UFormField :label="`背景模糊度：${draft.theme.backgroundBlur ?? 0}px`" description="0px 为原图清晰展示">
                        <input
                          v-model.number="draft.theme.backgroundBlur"
                          type="range"
                          min="0"
                          max="24"
                          step="1"
                          class="w-full accent-primary"
                        >
                      </UFormField>
                    </div>
                  </div>

                  <UFormField label="背景叠加纹理" hint="可叠加在预设 / 纯色 / 渐变 / 背景图之上">
                    <USelect
                      v-model="draft.theme.backgroundPattern"
                      :items="backgroundPatternOptions"
                      value-key="value"
                      label-key="label"
                      class="w-full"
                    />
                  </UFormField>
                </div>

                <!-- 3. Top Banner Cover & Avatar -->
                <div class="space-y-4 rounded-xl border border-muted bg-default p-4">
                  <p class="text-xs font-semibold uppercase tracking-wider text-muted">
                    3. 顶部封面 Banner 与头像
                  </p>

                  <UFormField label="顶部封面图 URL (Banner)" hint="可选，展示在卡片顶部，头像将自动叠压其下缘">
                    <div class="flex items-center gap-2">
                      <UInput
                        v-model="draft.theme.bannerImageUrl"
                        placeholder="https://..."
                        class="flex-1 font-mono"
                      />
                      <UButton
                        v-if="draft.theme.bannerImageUrl"
                        type="button"
                        label="移除"
                        color="neutral"
                        variant="ghost"
                        size="xs"
                        @click="draft.theme.bannerImageUrl = undefined"
                      />
                    </div>
                  </UFormField>

                  <div class="grid gap-4 sm:grid-cols-2">
                    <UFormField label="封面高度">
                      <USelect
                        v-model="draft.theme.bannerHeight"
                        :items="bannerHeightOptions"
                        value-key="value"
                        label-key="label"
                        class="w-full"
                      />
                    </UFormField>

                    <UFormField label="头像形状">
                      <USelect
                        v-model="draft.theme.avatarShape"
                        :items="avatarShapeOptions"
                        value-key="value"
                        label-key="label"
                        class="w-full"
                      />
                    </UFormField>
                  </div>
                </div>

                <!-- 4. Card Surface, Geometry & Typography -->
                <div class="space-y-4 rounded-xl border border-muted bg-default p-4">
                  <p class="text-xs font-semibold uppercase tracking-wider text-muted">
                    4. 卡片容器、排版与动效
                  </p>

                  <div class="grid gap-4 sm:grid-cols-2">
                    <UFormField label="卡片材质">
                      <USelect
                        v-model="draft.theme.surfaceStyle"
                        :items="surfaceStyleOptions"
                        value-key="value"
                        label-key="label"
                        class="w-full"
                      />
                    </UFormField>

                    <UFormField label="容器宽度" hint="大窗「桌面宽屏」可预览实际宽窄">
                      <USelect
                        v-model="draft.theme.cardMaxWidth"
                        :items="cardMaxWidthOptions"
                        value-key="value"
                        label-key="label"
                        class="w-full"
                      />
                    </UFormField>

                    <UFormField label="卡片圆角">
                      <USelect
                        v-model="draft.theme.cardRadius"
                        :items="cardRadiusOptions"
                        value-key="value"
                        label-key="label"
                        class="w-full"
                      />
                    </UFormField>

                    <UFormField label="卡片阴影">
                      <USelect
                        v-model="draft.theme.shadow"
                        :items="shadowOptions"
                        value-key="value"
                        label-key="label"
                        class="w-full"
                      />
                    </UFormField>

                    <UFormField label="字体风格">
                      <USelect
                        v-model="draft.theme.fontFamily"
                        :items="fontFamilyOptions"
                        value-key="value"
                        label-key="label"
                        class="w-full"
                      />
                    </UFormField>

                    <UFormField label="头部对齐方式">
                      <USelect
                        v-model="draft.theme.textAlign"
                        :items="textAlignOptions"
                        value-key="value"
                        label-key="label"
                        class="w-full"
                      />
                    </UFormField>

                    <UFormField label="按钮圆角">
                      <USelect
                        v-model="draft.theme.buttonStyle"
                        :items="buttonStyleOptions"
                        value-key="value"
                        label-key="label"
                        class="w-full"
                      />
                    </UFormField>

                    <UFormField label="按钮悬停动效">
                      <USelect
                        v-model="draft.theme.buttonHoverEffect"
                        :items="buttonHoverOptions"
                        value-key="value"
                        label-key="label"
                        class="w-full"
                      />
                    </UFormField>

                    <UFormField label="内容密度">
                      <USelect
                        v-model="draft.theme.layout"
                        :items="layoutOptions"
                        value-key="value"
                        label-key="label"
                        class="w-full"
                      />
                    </UFormField>
                  </div>
                </div>

                <!-- 5. Advanced Custom CSS -->
                <div class="space-y-3 rounded-xl border border-muted bg-default p-4">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <p class="text-xs font-semibold uppercase tracking-wider text-muted">
                      5. 高级自定义 CSS
                    </p>
                    <span class="font-mono text-[11px] text-muted">
                      {{ (draft.theme.customCss || '').length }} / 4000
                    </span>
                  </div>

                  <p class="text-xs leading-relaxed text-muted">
                    点击下方语义化类名即可快速插入规则块；预览和发布后 DOM 类名完全一致（系统会自动过滤 <code>&lt;/style&gt;</code> 与 <code>@import</code>）。
                  </p>

                  <div class="flex flex-wrap gap-1.5">
                    <button
                      v-for="sel in CARD_CUSTOM_CSS_SELECTORS"
                      :key="sel"
                      type="button"
                      class="rounded-md border border-default bg-elevated px-2 py-0.5 font-mono text-[11px] text-default transition-colors hover:border-primary hover:text-primary"
                      @click="appendCssSelector(sel)"
                    >
                      + {{ sel }}
                    </button>
                  </div>

                  <UTextarea
                    v-model="draft.theme.customCss"
                    :rows="6"
                    placeholder=".redirector-card { border-width: 2px; }&#10;.redirector-link { backdrop-filter: blur(8px); }"
                    class="w-full font-mono text-xs"
                  />
                </div>
              </template>

              <!-- SEO, i18n & Analytics -->
              <template v-else>
                <!-- Multi-Language (i18n) Config -->
                <div class="space-y-4 rounded-xl border border-primary/25 bg-primary/5 p-4">
                  <div class="space-y-1">
                    <div class="flex items-center gap-2">
                      <UIcon name="i-lucide-languages" class="size-4 text-primary" />
                      <p class="text-xs font-semibold text-highlighted">
                        {{ t('cards.i18nTitle') }}
                      </p>
                    </div>
                    <p class="text-xs leading-relaxed text-muted">
                      {{ t('cards.i18nDesc') }}
                    </p>
                  </div>

                  <div class="grid gap-3 sm:grid-cols-2">
                    <UCheckbox
                      v-model="i18nAutoDetect"
                      :label="t('cards.i18nAutoDetect')"
                    />
                    <UCheckbox
                      v-model="i18nShowSwitcher"
                      :label="t('cards.i18nShowSwitcher')"
                    />
                  </div>

                  <UFormField :label="t('cards.i18nDefaultLocale')">
                    <USelect
                      v-model="i18nDefaultLocale"
                      :items="publicLocaleItems"
                      value-key="value"
                      label-key="label"
                      size="sm"
                      class="w-full sm:w-64"
                    />
                  </UFormField>

                  <div class="space-y-3 border-t border-primary/15 pt-3">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                      <p class="text-xs font-medium text-highlighted">
                        {{ t('cards.i18nEditLocale') }}
                      </p>
                      <div class="flex flex-wrap items-center gap-1">
                        <UButton
                          v-for="loc in PUBLIC_LOCALES"
                          :key="loc"
                          type="button"
                          size="xs"
                          :label="PUBLIC_LOCALE_META[loc].label"
                          :color="i18nEditLocale === loc ? 'primary' : 'neutral'"
                          :variant="i18nEditLocale === loc ? 'solid' : 'outline'"
                          @click="i18nEditLocale = loc; previewLocale = loc"
                        />
                      </div>
                    </div>

                    <div class="grid gap-3 sm:grid-cols-2">
                      <UFormField :label="t('cards.i18nFieldTitle')">
                        <UInput
                          v-model="i18nFieldTitle"
                          :placeholder="draft.title"
                          size="sm"
                          class="w-full"
                        />
                      </UFormField>
                      <UFormField :label="t('cards.i18nFieldBadge')">
                        <UInput
                          v-model="i18nFieldBadge"
                          :placeholder="draft.badge || 'Single / Album'"
                          size="sm"
                          class="w-full"
                        />
                      </UFormField>
                      <UFormField :label="t('cards.i18nFieldSubtitle')" class="sm:col-span-2">
                        <UInput
                          v-model="i18nFieldSubtitle"
                          :placeholder="draft.subtitle || 'Choose music service'"
                          size="sm"
                          class="w-full"
                        />
                      </UFormField>
                      <UFormField :label="t('cards.i18nFieldBio')" class="sm:col-span-2">
                        <UTextarea
                          v-model="i18nFieldBio"
                          :rows="2"
                          :placeholder="draft.bio || ''"
                          size="sm"
                          class="w-full"
                        />
                      </UFormField>
                      <UFormField :label="t('cards.i18nFieldFooter')" class="sm:col-span-2">
                        <UInput
                          v-model="i18nFieldFooter"
                          :placeholder="draft.footerText || ''"
                          size="sm"
                          class="w-full"
                        />
                      </UFormField>
                    </div>
                  </div>
                </div>

                <UFormField label="自定义网页标题 (metaTitle)" hint="留空使用卡片标题">
                  <UInput v-model="draft.seo.metaTitle" placeholder="SEO / 社媒分享卡片标题" class="w-full" />
                </UFormField>

                <UFormField label="页面描述 (metaDescription)" hint="留空使用简介">
                  <UTextarea v-model="draft.seo.metaDescription" :rows="2" placeholder="社媒转发时展示的摘要" class="w-full" />
                </UFormField>

                <UFormField label="OG 封面图 URL" hint="推荐 1200×630">
                  <UInput v-model="draft.seo.ogImage" placeholder="https://..." class="w-full font-mono" />
                </UFormField>

                <div class="space-y-3 rounded-xl border border-muted bg-default p-4">
                  <UCheckbox
                    v-model="draft.analytics.enableWebAnalytics"
                    label="启用页面统计（Cloudflare / PostHog / Umami / Plausible / GA4 / Custom Beacon）"
                  />
                  <UCheckbox
                    v-model="draft.seo.noindex"
                    label="禁止搜索引擎收录 (noindex, nofollow)"
                  />
                </div>
              </template>
            </div>
          </section>

          <!-- Column 3: Sticky Real-Time WYSIWYG Preview -->
          <aside class="xl:sticky xl:top-6 xl:self-start">
            <div class="overflow-hidden rounded-[1.75rem] border border-default bg-elevated shadow-xl ring-1 ring-black/5 dark:ring-white/10">
              <div class="flex items-center justify-between gap-2 border-b border-muted bg-default/90 px-4 py-2.5 text-[11px]">
                <div class="flex items-center gap-1.5 shrink-0">
                  <span class="size-2.5 rounded-full bg-rose-400/80" />
                  <span class="size-2.5 rounded-full bg-amber-400/80" />
                  <span class="size-2.5 rounded-full bg-emerald-400/80" />
                </div>
                <div class="flex min-w-0 flex-1 items-center justify-center">
                  <span class="truncate rounded-full border border-muted bg-elevated px-2.5 py-0.5 font-mono text-[11px] text-muted">
                    {{ activeDomain }}/{{ draft.slug || 'slug' }}
                  </span>
                </div>
                <USelect
                  v-model="selectedPreviewLocale"
                  :items="previewLocaleItems"
                  value-key="value"
                  label-key="label"
                  size="xs"
                  class="w-24 shrink-0"
                />
                <button
                  type="button"
                  title="放大预览（支持桌面 / 手机视口切换）"
                  class="inline-flex size-6 shrink-0 items-center justify-center rounded-md border border-muted bg-elevated text-muted transition-colors hover:border-accented hover:text-highlighted"
                  @click="cardPreviewModalOpen = true"
                >
                  <UIcon name="i-lucide-maximize-2" class="size-3.5" />
                </button>
              </div>
              <div class="max-h-[640px] overflow-y-auto">
                <CardRenderer :card="draft" :forced-locale="previewLocale" preview />
              </div>
            </div>
          </aside>
        </div>
      </div>

      <!-- Modal 1: No-MCP AI Prompt Preview & One-Click Copy -->
      <UModal
        v-model:open="promptModalOpen"
        title="AI 提示词预览与一键复制（无需 MCP）"
        description="复制后可直接发给 ChatGPT / Claude / Gemini / DeepSeek；将 AI 回复再粘贴回来即可自动解析渲染。"
        :ui="{ content: 'sm:max-w-3xl' }"
      >
        <template #body>
          <div class="space-y-4">
            <div class="flex flex-wrap items-center gap-1.5">
              <UButton
                type="button"
                label="新建卡片提示词"
                icon="i-lucide-sparkles"
                size="xs"
                :color="aiPromptPreviewMode === 'create' ? 'primary' : 'neutral'"
                :variant="aiPromptPreviewMode === 'create' ? 'solid' : 'outline'"
                @click="aiPromptPreviewMode = 'create'"
              />
              <UButton
                type="button"
                label="改稿提示词（含当前卡片）"
                icon="i-lucide-wand-sparkles"
                size="xs"
                :color="aiPromptPreviewMode === 'refine' ? 'primary' : 'neutral'"
                :variant="aiPromptPreviewMode === 'refine' ? 'solid' : 'outline'"
                @click="aiPromptPreviewMode = 'refine'"
              />
              <UButton
                type="button"
                label="System 规范"
                icon="i-lucide-file-text"
                size="xs"
                :color="aiPromptPreviewMode === 'system' ? 'primary' : 'neutral'"
                :variant="aiPromptPreviewMode === 'system' ? 'solid' : 'outline'"
                @click="aiPromptPreviewMode = 'system'"
              />
              <UButton
                type="button"
                label="Agent Skill (SKILL.md)"
                icon="i-lucide-book-open"
                size="xs"
                :color="aiPromptPreviewMode === 'skill' ? 'primary' : 'neutral'"
                :variant="aiPromptPreviewMode === 'skill' ? 'solid' : 'outline'"
                @click="aiPromptPreviewMode = 'skill'"
              />
            </div>

            <div class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-muted bg-default px-3 py-2">
              <div class="flex min-w-0 flex-1 items-center gap-2">
                <UIcon name="i-lucide-link" class="size-3.5 shrink-0 text-primary" />
                <span class="shrink-0 text-[11px] font-medium text-muted">Skill Raw：</span>
                <a
                  :href="CARD_SKILL_RAW_URL"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="truncate font-mono text-[11px] text-primary hover:underline"
                >
                  {{ CARD_SKILL_RAW_URL }}
                </a>
              </div>
              <UButton
                type="button"
                label="复制 Raw 链接"
                icon="i-lucide-copy"
                color="neutral"
                variant="outline"
                size="xs"
                @click="copySkillRawUrl"
              />
            </div>

            <UFormField
              v-if="aiPromptPreviewMode === 'create' || aiPromptPreviewMode === 'refine'"
              label="补充你的生成 / 修改需求（实时拼入下方提示词）"
              hint="可选"
            >
              <UInput
                v-model="aiGoalInput"
                placeholder="例如：极客独立开发者 Bento 主页，2 列数据指标 + 4 个项目格子 + 一键复制微信号"
                class="w-full"
              />
            </UFormField>

            <div class="space-y-1.5">
              <div class="flex items-center justify-between text-xs text-muted">
                <span>实时提示词预览（只读，可直接全选或点击右下角一键复制）</span>
                <span class="font-mono">{{ previewAiPromptText.length }} chars</span>
              </div>
              <UTextarea
                :model-value="previewAiPromptText"
                :rows="16"
                readonly
                class="w-full font-mono text-xs"
              />
            </div>
          </div>
        </template>

        <template #footer>
          <div class="flex w-full flex-wrap items-center justify-between gap-2">
            <UButton
              type="button"
              label="智能粘贴 AI 结果"
              icon="i-lucide-clipboard-paste"
              color="success"
              variant="soft"
              @click="pasteAiOutputFromClipboard"
            />
            <div class="flex items-center gap-2">
              <UButton
                type="button"
                label="关闭"
                color="neutral"
                variant="ghost"
                @click="promptModalOpen = false"
              />
              <UButton
                type="button"
                label="一键复制当前提示词"
                icon="i-lucide-copy"
                color="primary"
                @click="copyAiPrompt(aiPromptPreviewMode)"
              />
            </div>
          </div>
        </template>
      </UModal>

      <!-- Modal 2: Full-Window Responsive Card Preview -->
      <UModal
        v-model:open="cardPreviewModalOpen"
        :title="`聚合卡片实时预览 · /${draft.slug || 'slug'}`"
        description="切换手机 / 桌面视口、语言与主题，实时验证静态预渲染最终效果。"
        :ui="{ content: 'sm:max-w-5xl' }"
      >
        <template #body>
          <div class="space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div class="flex flex-wrap items-center gap-1.5">
                <UButton
                  type="button"
                  label="手机视口 (390px)"
                  icon="i-lucide-smartphone"
                  size="xs"
                  :color="cardPreviewViewport === 'mobile' ? 'primary' : 'neutral'"
                  :variant="cardPreviewViewport === 'mobile' ? 'solid' : 'outline'"
                  @click="cardPreviewViewport = 'mobile'"
                />
                <UButton
                  type="button"
                  label="桌面宽屏"
                  icon="i-lucide-monitor"
                  size="xs"
                  :color="cardPreviewViewport === 'desktop' ? 'primary' : 'neutral'"
                  :variant="cardPreviewViewport === 'desktop' ? 'solid' : 'outline'"
                  @click="cardPreviewViewport = 'desktop'"
                />
                <USelect
                  v-model="selectedPreviewLocale"
                  :items="previewLocaleItems"
                  value-key="value"
                  label-key="label"
                  icon="i-lucide-languages"
                  size="xs"
                  class="w-32"
                />
                <UBadge
                  :color="draft.renderMode === 'json-render' ? 'primary' : 'neutral'"
                  variant="soft"
                  size="xs"
                  :label="draft.renderMode === 'json-render' ? 'json-render 自由布局' : '标准表单模式'"
                />
              </div>

              <div class="flex flex-wrap items-center gap-1">
                <UButton
                  v-for="preset in themeList"
                  :key="preset.id"
                  type="button"
                  :label="preset.label"
                  size="xs"
                  :color="draft.theme.preset === preset.id ? 'primary' : 'neutral'"
                  :variant="draft.theme.preset === preset.id ? 'soft' : 'ghost'"
                  @click="setThemePreset(preset.id)"
                />
              </div>
            </div>

            <div class="flex justify-center rounded-2xl border border-default bg-muted/40 p-4">
              <div
                class="overflow-hidden rounded-3xl border border-default shadow-xl transition-all duration-200"
                :class="cardPreviewViewport === 'mobile' ? 'w-full max-w-[390px]' : 'w-full max-w-4xl'"
              >
                <div class="max-h-[70vh] overflow-y-auto">
                  <CardRenderer
                    :card="draft"
                    :forced-locale="previewLocale"
                    preview
                    :full-width="cardPreviewViewport === 'desktop'"
                  />
                </div>
              </div>
            </div>
          </div>
        </template>

        <template #footer>
          <div class="flex w-full items-center justify-between gap-2">
            <span class="font-mono text-xs text-muted">
              https://{{ activeDomain }}/{{ draft.slug || 'slug' }}
            </span>
            <UButton
              type="button"
              label="关闭预览"
              color="neutral"
              variant="outline"
              @click="cardPreviewModalOpen = false"
            />
          </div>
        </template>
      </UModal>
    </template>
  </UDashboardPanel>
</template>

<style scoped>
.admin-brand-chip-svg :deep(svg) {
  display: block;
  height: 15px;
  width: auto;
  max-width: 120px;
}
</style>

