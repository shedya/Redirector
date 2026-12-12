<script setup lang="ts">
import * as z from 'zod'
import {
  autoFixAndValidateCardJsonSpec,
  buildCardAiPrompt,
  CARD_CATALOG_REFERENCE,
  CARD_JSON_PRESETS,
  cardToJsonRenderSpec,
  getCardCatalogPrompt,
  parseAiCardSpecOutput,
  validateCardJsonSpec,
  type CardAiPromptMode,
  type CardJsonSpec,
  type CardSpecValidationIssue,
} from '~~/shared/json-render/card-catalog'
import {
  cardButtonStyleSchema,
  cardInputSchema,
  cardLayoutSchema,
  cardRenderModeSchema,
  cardThemePresetSchema,
  socialPlatformSchema,
  type CardConfig,
  type CardLinkItem,
  type CardRenderMode,
  type CardSocialItem,
  type CardThemePreset,
  type SocialPlatform,
} from '~~/shared/schemas/card'
import {
  CARD_THEMES,
  COMMON_LINK_ICONS,
  SOCIAL_PLATFORM_META,
} from '~~/shared/utils/card-themes'
import { generateRandomSlug } from '~~/shared/utils/random-slug'
import { extractErrorMessage } from '~/composables/useAdminState'

definePageMeta({ layout: 'admin' })
useHead({ title: '聚合卡片页编辑 · Redirector' })

const toast = useToast()
const {
  activeDomain,
  activeDomainItem,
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
    theme: {
      preset: 'glass',
      accentColor: undefined,
      buttonStyle: 'rounded',
      layout: 'centered',
    },
    socials: [],
    links: [
      {
        id: `lnk_${Date.now().toString(36)}`,
        title: '主推链接',
        subtitle: '点击访问',
        url: 'https://example.com',
        icon: 'i-lucide-arrow-up-right',
        badge: '',
        highlight: true,
        enabled: true,
      },
    ],
    jsonSpec: undefined,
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

const editorTabs = computed(() => [
  { label: '基础信息', value: 'basic', icon: 'i-lucide-user' },
  {
    label: draft.value.renderMode === 'json-render' ? '自由布局 · JSON' : '自由布局 (JSON)',
    value: 'json',
    icon: 'i-lucide-blocks',
  },
  { label: '链接列表', value: 'links', icon: 'i-lucide-link' },
  { label: '社交图标', value: 'socials', icon: 'i-lucide-share-2' },
  { label: '外观主题', value: 'theme', icon: 'i-lucide-palette' },
  { label: 'SEO 与统计', value: 'seo', icon: 'i-lucide-search' },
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
  draft.value.renderMode = 'json-render'
  draft.value.jsonSpec = preset.build({
    title: draft.value.title,
    subtitle: draft.value.subtitle,
    domain: activeDomain.value || undefined,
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

const buttonStyleOptions = [
  { label: '圆角卡片 (rounded)', value: 'rounded' },
  { label: '胶囊按钮 (pill)', value: 'pill' },
  { label: '利落方角 (sharp)', value: 'sharp' },
]

const layoutOptions = [
  { label: '标准舒展', value: 'centered' },
  { label: '紧凑模式', value: 'compact' },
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

async function loadCards(preferSlug?: string) {
  if (!activeDomain.value) {
    cards.value = []
    selectedOriginalSlug.value = null
    draft.value = createEmptyCard()
    syncJsonTextFromDraft()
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
      selectCard(found)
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

/**
 * Select a bio-link card in the editor to view and preview it. Use when the user wants to inspect or work on a specific card.
 * @tool readonly
 */
function selectCard(card: CardConfig) {
  selectedOriginalSlug.value = card.slug
  draft.value = JSON.parse(JSON.stringify(card)) as CardConfig
  syncJsonTextFromDraft()
}

function startNewCard() {
  selectedOriginalSlug.value = null
  draft.value = createEmptyCard()
  syncJsonTextFromDraft()
  editorTab.value = 'basic'
}

function randomizeCardSlug() {
  draft.value.slug = generateRandomSlug({
    length: 6,
    existing: cards.value
      .filter(c => c.slug !== selectedOriginalSlug.value)
      .map(c => c.slug),
  })
}

function addLink() {
  const item: CardLinkItem = {
    id: `lnk_${Date.now().toString(36)}_${draft.value.links.length}`,
    title: '新链接按钮',
    subtitle: '',
    url: 'https://',
    icon: 'i-lucide-arrow-up-right',
    badge: '',
    highlight: false,
    enabled: true,
  }
  draft.value.links.push(item)
}

function moveLink(index: number, delta: -1 | 1) {
  const next = index + delta
  if (next < 0 || next >= draft.value.links.length) return
  const arr = [...draft.value.links]
  const [moved] = arr.splice(index, 1)
  arr.splice(next, 0, moved!)
  draft.value.links = arr
}

function removeLink(index: number) {
  draft.value.links.splice(index, 1)
}

function addSocial() {
  const item: CardSocialItem = {
    platform: 'github',
    url: 'https://',
    label: '',
  }
  draft.value.socials.push(item)
}

function removeSocial(index: number) {
  draft.value.socials.splice(index, 1)
}

function setThemePreset(preset: CardThemePreset) {
  draft.value.theme.preset = preset
}

/**
 * Save the current bio-link card draft for the active domain. Use when the user wants to persist their card edits.
 * @tool consequential
 */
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
    await loadCards(res.card.slug)
    toast.add({
      title: `卡片 "/${res.card.slug}" 已保存到 D1`,
      description: '预览效果与构建预渲染一致，记得点击「发布上线」同步到边缘节点。',
      color: 'success',
      icon: 'i-lucide-check-circle',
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

/**
 * Delete the currently selected bio-link card. Use when the user asks to remove the active card page.
 * @tool confirm
 */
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

const listCardsTool = defineAgentTool({
  name: 'list_cards',
  description: 'List bio-link aggregator cards for the active domain, or return details of one card by slug including its json-render layout spec. Use when the user asks what cards exist or wants to inspect a card.',
  input: z.object({
    slug: z.string().optional().describe('Optional card slug to inspect in detail, such as links.'),
  }),
  annotations: { readOnlyHint: true },
  execute({ slug }) {
    if (slug?.trim()) {
      const normalized = slug.trim().toLowerCase()
      const found = cards.value.find(c => c.slug === normalized)
      if (!found) {
        throw new Error(`Card "/${normalized}" not found. Available: ${cards.value.map(c => c.slug).join(', ') || 'none'}.`)
      }
      return {
        domain: activeDomain.value,
        slug: found.slug,
        enabled: found.enabled,
        renderMode: found.renderMode ?? 'standard',
        title: found.title,
        subtitle: found.subtitle || undefined,
        bio: found.bio || undefined,
        badge: found.badge || undefined,
        theme: found.theme,
        socials: found.socials.slice(0, 12),
        links: found.links.slice(0, 15).map(l => ({
          id: l.id,
          title: l.title,
          url: l.url,
          enabled: l.enabled,
          highlight: l.highlight || undefined,
          badge: l.badge || undefined,
        })),
        totalLinks: found.links.length,
        jsonSpec: found.jsonSpec,
      }
    }

    return {
      domain: activeDomain.value,
      selectedSlug: selectedOriginalSlug.value,
      total: cards.value.length,
      cards: cards.value.slice(0, 20).map(c => ({
        slug: c.slug,
        title: c.title,
        enabled: c.enabled,
        renderMode: c.renderMode ?? 'standard',
        theme: c.theme.preset,
        linkCount: c.links.length,
        socialCount: c.socials.length,
        jsonElements: c.jsonSpec ? Object.keys(c.jsonSpec.elements).length : 0,
      })),
    }
  },
})

const getCardRenderCatalogTool = defineAgentTool({
  name: 'get_card_render_catalog',
  description: 'Inspect the allowed json-render card components, actions, preset templates, and authoring prompt rules. Use when designing or generating a freeform Bento bio-link card layout before calling upsert_card.',
  input: z.object({
    presetId: z.string().optional().describe('Optional preset template id to return its full starter jsonSpec (bento-creator, product-launch, or developer-hub).'),
    includePrompt: z.boolean().optional().describe('Set true to include the full catalog system prompt instructions.'),
  }),
  annotations: { readOnlyHint: true },
  execute({ presetId, includePrompt }) {
    const selectedPreset = presetId
      ? CARD_JSON_PRESETS.find(p => p.id === presetId.trim())
      : undefined

    return {
      components: CARD_CATALOG_REFERENCE.components,
      actions: CARD_CATALOG_REFERENCE.actions,
      presets: CARD_JSON_PRESETS.map(p => ({
        id: p.id,
        name: p.name,
        description: p.description,
      })),
      ...(selectedPreset
        ? {
            presetSpec: selectedPreset.build({
              domain: activeDomain.value || undefined,
            }),
          }
        : {}),
      ...(includePrompt ? { prompt: getCardCatalogPrompt() } : {}),
    }
  },
})

const upsertCardTool = defineAgentTool({
  name: 'upsert_card',
  description: 'Create or update a bio-link aggregator card in standard or json-render freeform layout mode and save it for the active domain. Use when the user wants to create, redesign, or edit a link-in-bio page.',
  input: z.object({
    slug: z.string().optional().describe('Custom URL slug like links or bio. Omit or pass "random" to auto-generate a unique slug.'),
    renderMode: cardRenderModeSchema.optional().describe('Render mode: standard or json-render. Defaults to json-render when jsonSpec or presetId is supplied.'),
    title: z.string().min(1).max(80).optional().describe('Display title shown on the card and page metadata. Required when creating a new card.'),
    subtitle: z.string().max(120).optional().describe('Optional subtitle or handle like @brand.'),
    bio: z.string().max(400).optional().describe('Optional short profile bio text.'),
    badge: z.string().max(32).optional().describe('Optional badge label like Official.'),
    enabled: z.boolean().optional().describe('Whether to prerender this card page live. Defaults to true.'),
    themePreset: cardThemePresetSchema.optional().describe('Visual theme preset: minimal, glass, midnight, sunset, forest, or ocean.'),
    buttonStyle: cardButtonStyleSchema.optional().describe('Button shape: rounded, pill, or sharp.'),
    layout: cardLayoutSchema.optional().describe('Spacing layout: centered or compact.'),
    accentColor: z.string().optional().describe('Optional hex accent color like #6366f1, or empty string to reset.'),
    footerText: z.string().max(120).optional().describe('Optional footer text at the bottom of the card.'),
    presetId: z.string().optional().describe('Optional starter json-render preset id: bento-creator, product-launch, or developer-hub.'),
    jsonSpec: z.union([z.string(), z.record(z.string(), z.unknown())]).optional().describe('Full json-render Spec object (or JSON string) with root and elements matching get_card_render_catalog.'),
    links: z.array(z.object({
      title: z.string().min(1).max(80).describe('Link button title.'),
      url: z.string().min(1).describe('Destination https URL, mailto:, or internal shortlink like /gh.'),
      subtitle: z.string().max(140).optional().describe('Optional secondary text under the link title.'),
      badge: z.string().max(24).optional().describe('Optional short badge like NEW or HOT.'),
      highlight: z.boolean().optional().describe('Highlight as primary featured link.'),
      enabled: z.boolean().optional().describe('Whether this link button is visible. Defaults to true.'),
    })).max(50).optional().describe('Replaces the card links list when provided.'),
    socials: z.array(z.object({
      platform: socialPlatformSchema.describe('Social icon platform name.'),
      url: z.string().min(1).describe('Profile https URL or mailto: link.'),
      label: z.string().max(40).optional().describe('Optional hover label.'),
    })).max(12).optional().describe('Replaces the social icon bar when provided.'),
  }),
  annotations: { consequentialHint: true },
  async execute(input, { signal }) {
    if (!activeDomain.value) {
      throw new Error('No active domain selected.')
    }

    const rawSlug = input.slug?.trim().toLowerCase()
    const normalizedSlug = (!rawSlug || rawSlug === 'random')
      ? generateRandomSlug({ length: 6, existing: cards.value.map(c => c.slug) })
      : rawSlug
    const existing = cards.value.find(c => c.slug === normalizedSlug)
    const base = existing
      ? (JSON.parse(JSON.stringify(existing)) as CardConfig)
      : createEmptyCard()

    let resolvedJsonSpec: CardJsonSpec | undefined = base.jsonSpec
    if (input.jsonSpec !== undefined) {
      let rawSpec: unknown = input.jsonSpec
      if (typeof rawSpec === 'string') {
        try {
          rawSpec = JSON.parse(rawSpec)
        }
        catch (err) {
          throw new Error(`Invalid jsonSpec JSON string: ${err instanceof Error ? err.message : 'parse error'}`)
        }
      }
      const checked = autoFixAndValidateCardJsonSpec(rawSpec)
      if (!checked.valid || !checked.spec) {
        throw new Error(`Invalid jsonSpec: ${checked.issues.map(i => (i.path ? `${i.path}: ${i.message}` : i.message)).join('; ')}`)
      }
      resolvedJsonSpec = checked.spec
    }
    else if (input.presetId) {
      const preset = CARD_JSON_PRESETS.find(p => p.id === input.presetId?.trim())
      if (!preset) {
        throw new Error(`Unknown presetId "${input.presetId}". Available: ${CARD_JSON_PRESETS.map(p => p.id).join(', ')}.`)
      }
      resolvedJsonSpec = preset.build({
        title: input.title ?? base.title,
        subtitle: input.subtitle ?? base.subtitle,
        domain: activeDomain.value || undefined,
      })
    }

    const resolvedRenderMode: CardRenderMode = input.renderMode
      ?? (input.jsonSpec !== undefined || input.presetId ? 'json-render' : (base.renderMode ?? 'standard'))

    const candidate = {
      ...base,
      slug: normalizedSlug,
      renderMode: resolvedRenderMode,
      title: input.title ?? base.title,
      subtitle: input.subtitle ?? base.subtitle,
      bio: input.bio ?? base.bio,
      badge: input.badge ?? base.badge,
      enabled: input.enabled ?? base.enabled,
      footerText: input.footerText ?? base.footerText,
      theme: {
        ...base.theme,
        preset: input.themePreset ?? base.theme.preset,
        buttonStyle: input.buttonStyle ?? base.theme.buttonStyle,
        layout: input.layout ?? base.theme.layout,
        accentColor: input.accentColor !== undefined ? input.accentColor : base.theme.accentColor,
      },
      links: input.links
        ? input.links.map((l, idx) => ({
            id: `lnk_${Date.now().toString(36)}_${idx}`,
            title: l.title,
            subtitle: l.subtitle ?? '',
            url: l.url,
            icon: 'i-lucide-arrow-up-right',
            badge: l.badge ?? '',
            highlight: l.highlight ?? false,
            enabled: l.enabled ?? true,
          }))
        : base.links,
      socials: input.socials
        ? input.socials.map(s => ({
            platform: s.platform,
            url: s.url,
            label: s.label ?? '',
          }))
        : base.socials,
      jsonSpec: resolvedJsonSpec,
    }

    if (candidate.renderMode === 'json-render' && !candidate.jsonSpec) {
      candidate.jsonSpec = cardToJsonRenderSpec(candidate)
    }

    const parsed = cardInputSchema.safeParse(candidate)
    if (!parsed.success) {
      throw new Error(parsed.error.issues.map(i => i.message).join('; '))
    }

    saving.value = true
    try {
      const res = await $fetch<{ card: CardConfig }>(
        `/api/domains/${encodeURIComponent(activeDomain.value)}/cards/${encodeURIComponent(parsed.data.slug)}`,
        {
          method: 'PUT',
          signal,
          body: {
            ...parsed.data,
            originalSlug: existing?.slug,
          },
        },
      )

      await refreshDomains()
      await loadCards(res.card.slug)
      toast.add({
        title: `卡片 "/${res.card.slug}" 已保存`,
        color: 'success',
        icon: 'i-lucide-check-circle',
      })

      return {
        action: existing ? 'updated' : 'created',
        domain: activeDomain.value,
        slug: res.card.slug,
        renderMode: res.card.renderMode,
        title: res.card.title,
        enabled: res.card.enabled,
        theme: res.card.theme.preset,
        linkCount: res.card.links.length,
        socialCount: res.card.socials.length,
        jsonElements: res.card.jsonSpec ? Object.keys(res.card.jsonSpec.elements).length : 0,
      }
    }
    finally {
      saving.value = false
    }
  },
})

const hasActiveDomain = computed(() => Boolean(activeDomain.value))
useAgentTool(listCardsTool, { enabled: hasActiveDomain })
useAgentTool(getCardRenderCatalogTool, { enabled: hasActiveDomain })
useAgentTool(upsertCardTool, { enabled: hasActiveDomain })
</script>

<template>
  <UDashboardPanel id="admin-cards">
    <template #header>
      <UDashboardNavbar title="聚合卡片页编辑器">
        <template #leading>
          <UDashboardSidebarCollapse />
        </template>

        <template #right>
          <div class="flex items-center gap-2">
            <UButton
              label="AI 提示词"
              icon="i-lucide-sparkles"
              color="primary"
              variant="soft"
              size="sm"
              :disabled="!activeDomain"
              @click="openPromptModal()"
            />
            <UButton
              label="大窗预览"
              icon="i-lucide-maximize-2"
              color="neutral"
              variant="outline"
              size="sm"
              :disabled="!activeDomain"
              @click="cardPreviewModalOpen = true"
            />
            <UButton
              label="新建卡片"
              icon="i-lucide-plus"
              color="neutral"
              variant="outline"
              size="sm"
              :disabled="!activeDomain"
              @click="startNewCard"
            />
            <UButton
              v-if="selectedOriginalSlug"
              label="删除"
              icon="i-lucide-trash-2"
              color="error"
              variant="soft"
              size="sm"
              :loading="deleting"
              @click="deleteCurrentCard"
            />
            <UButton
              label="保存卡片到 D1"
              icon="i-lucide-save"
              color="primary"
              size="sm"
              :loading="saving"
              :disabled="!activeDomain"
              @click="saveCard"
            />
            <UButton
              v-if="activeDomainItem?.hasUnpublishedChanges"
              label="发布上线"
              icon="i-lucide-rocket"
              color="neutral"
              variant="outline"
              size="sm"
              :loading="publishing"
              :disabled="!activeDomainItem.hasDeployHook"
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
                <div class="rounded-xl border border-muted bg-default p-3.5">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p class="text-xs font-semibold text-highlighted">
                        页面渲染引擎
                      </p>
                      <p class="text-xs text-muted">
                        两种模式均在构建时静态预渲染，公开访问 0 Worker 额度。
                      </p>
                    </div>
                    <div class="flex items-center gap-1.5">
                      <UButton
                        type="button"
                        label="标准表单"
                        icon="i-lucide-list"
                        size="xs"
                        :color="draft.renderMode === 'standard' ? 'primary' : 'neutral'"
                        :variant="draft.renderMode === 'standard' ? 'solid' : 'outline'"
                        @click="setRenderMode('standard')"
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
                  <UFormField label="展示标题" required>
                    <UInput v-model="draft.title" placeholder="我的个人主页" class="w-full" />
                  </UFormField>
                  <UFormField label="认证徽章" hint="可选">
                    <UInput v-model="draft.badge" placeholder="Official / Creator" class="w-full" />
                  </UFormField>
                </div>

                <div class="grid gap-4 sm:grid-cols-2">
                  <UFormField label="副标题 / Handle" hint="可选">
                    <UInput v-model="draft.subtitle" placeholder="@handle" class="w-full" />
                  </UFormField>
                  <UFormField label="头像图片 URL" hint="可选，留空自动用首字母">
                    <UInput v-model="draft.avatarUrl" placeholder="https://..." class="w-full font-mono" />
                  </UFormField>
                </div>

                <UFormField label="个人简介 / 欢迎语">
                  <UTextarea v-model="draft.bio" :rows="3" placeholder="简短介绍这个聚合页的内容..." class="w-full" />
                </UFormField>

                <UFormField label="底部页脚文案" hint="可选">
                  <UInput v-model="draft.footerText" placeholder="Powered by ..." class="w-full" />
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
                      由 @json-render/vue 与受控 Zod Catalog 驱动，自动继承当前主题配色与点击埋点；也支持通过 WebMCP 让 AI 代理直接生成。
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
                <div class="flex items-center justify-between">
                  <p class="text-xs text-muted">
                    卡片主体链接按钮，支持高亮主推样式、角标与顺序调整。
                  </p>
                  <UButton
                    label="添加链接"
                    icon="i-lucide-plus"
                    size="xs"
                    @click="addLink"
                  />
                </div>

                <div v-if="draft.links.length === 0" class="rounded-xl border border-dashed border-default p-6 text-center text-sm text-muted">
                  暂无链接按钮，点击右上角「添加链接」。
                </div>

                <div v-else class="space-y-3">
                  <div
                    v-for="(link, index) in draft.links"
                    :key="link.id"
                    class="rounded-xl border border-muted bg-default p-4 space-y-3"
                  >
                    <div class="flex items-center justify-between gap-2">
                      <span class="font-mono text-xs text-muted">#{{ index + 1 }}</span>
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
                      <UInput v-model="link.title" placeholder="按钮标题" size="sm" />
                      <UInput v-model="link.subtitle" placeholder="副标题说明（可选）" size="sm" />
                    </div>

                    <UInput v-model="link.url" placeholder="https://... 或站内短链 /gh" size="sm" class="w-full font-mono" />

                    <div class="grid gap-3 sm:grid-cols-3">
                      <USelect
                        v-model="link.icon"
                        :items="linkIconItems"
                        value-key="value"
                        label-key="label"
                        size="sm"
                      />
                      <UInput v-model="link.badge" placeholder="角标如 NEW / HOT" size="sm" />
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
                <div class="space-y-2">
                  <p class="text-sm font-medium text-highlighted">
                    选择主题预设
                  </p>
                  <div class="grid gap-2.5 sm:grid-cols-2">
                    <button
                      v-for="preset in themeList"
                      :key="preset.id"
                      type="button"
                      class="flex items-center gap-3 rounded-xl border p-3 text-left transition-all"
                      :class="draft.theme.preset === preset.id
                        ? 'border-primary ring-2 ring-primary/20 bg-primary/5'
                        : 'border-default bg-default hover:border-accented'"
                      @click="setThemePreset(preset.id)"
                    >
                      <span
                        class="size-8 shrink-0 rounded-lg border border-black/10"
                        :style="{ backgroundColor: preset.defaultAccent }"
                      />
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
                </div>

                <div class="grid gap-4 sm:grid-cols-3">
                  <UFormField label="按钮圆角">
                    <USelect
                      v-model="draft.theme.buttonStyle"
                      :items="buttonStyleOptions"
                      value-key="value"
                      label-key="label"
                      class="w-full"
                    />
                  </UFormField>

                  <UFormField label="页面密度">
                    <USelect
                      v-model="draft.theme.layout"
                      :items="layoutOptions"
                      value-key="value"
                      label-key="label"
                      class="w-full"
                    />
                  </UFormField>

                  <UFormField label="自定义高亮色" hint="留空用预设">
                    <UInput
                      v-model="draft.theme.accentColor"
                      placeholder="#6366f1"
                      class="w-full font-mono"
                    />
                  </UFormField>
                </div>
              </template>

              <!-- SEO & Analytics -->
              <template v-else>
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
                    label="注入 Cloudflare Web Analytics 统计脚本（需在「域名管理」填写 Token）"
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
            <div class="overflow-hidden rounded-[2rem] border-4 border-zinc-800 bg-zinc-950 shadow-xl dark:border-zinc-700">
              <div class="flex items-center justify-between gap-2 bg-zinc-900 px-4 py-2 text-[11px] font-mono text-zinc-400">
                <span class="shrink-0">实时预渲染预览</span>
                <div class="flex min-w-0 items-center gap-1.5">
                  <span class="truncate">{{ activeDomain }}/{{ draft.slug || 'slug' }}</span>
                  <button
                    type="button"
                    title="放大预览（支持桌面 / 手机视口切换）"
                    class="inline-flex size-5 shrink-0 items-center justify-center rounded bg-zinc-800 text-zinc-300 transition-colors hover:bg-zinc-700 hover:text-white"
                    @click="cardPreviewModalOpen = true"
                  >
                    <UIcon name="i-lucide-maximize-2" class="size-3" />
                  </button>
                </div>
              </div>
              <div class="max-h-[640px] overflow-y-auto">
                <CardRenderer :card="draft" preview />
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
        description="切换手机 / 桌面视口与主题，实时验证静态预渲染最终效果。"
        :ui="{ content: 'sm:max-w-4xl' }"
      >
        <template #body>
          <div class="space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div class="flex items-center gap-1.5">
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
                :class="cardPreviewViewport === 'mobile' ? 'w-full max-w-[390px]' : 'w-full max-w-2xl'"
              >
                <div class="max-h-[70vh] overflow-y-auto">
                  <CardRenderer :card="draft" preview />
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
