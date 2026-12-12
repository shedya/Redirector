<script setup lang="ts">
import * as z from 'zod'
import {
  cardButtonStyleSchema,
  cardInputSchema,
  cardLayoutSchema,
  cardThemePresetSchema,
  socialPlatformSchema,
  type CardConfig,
  type CardLinkItem,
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

function createEmptyCard(): CardConfig {
  const now = new Date().toISOString()
  return {
    version: 1,
    slug: '',
    enabled: true,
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

const editorTabs = [
  { label: '基础信息', value: 'basic', icon: 'i-lucide-user' },
  { label: '链接列表', value: 'links', icon: 'i-lucide-link' },
  { label: '社交图标', value: 'socials', icon: 'i-lucide-share-2' },
  { label: '外观主题', value: 'theme', icon: 'i-lucide-palette' },
  { label: 'SEO 与统计', value: 'seo', icon: 'i-lucide-search' },
]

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
}

function startNewCard() {
  selectedOriginalSlug.value = null
  draft.value = createEmptyCard()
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
  description: 'List bio-link aggregator cards for the active domain, or return details of one card by slug. Use when the user asks what cards exist or wants to inspect a card.',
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
        theme: c.theme.preset,
        linkCount: c.links.length,
        socialCount: c.socials.length,
      })),
    }
  },
})

const upsertCardTool = defineAgentTool({
  name: 'upsert_card',
  description: 'Create or update a bio-link aggregator card and save it for the active domain, with custom or random slug support. Use when the user wants to create or edit a link-in-bio page.',
  input: z.object({
    slug: z.string().optional().describe('Custom URL slug like links or bio. Omit or pass "random" to auto-generate a unique slug.'),
    title: z.string().min(1).max(80).optional().describe('Display title shown on the card. Required when creating a new card.'),
    subtitle: z.string().max(120).optional().describe('Optional subtitle or handle like @brand.'),
    bio: z.string().max(400).optional().describe('Optional short profile bio text.'),
    badge: z.string().max(32).optional().describe('Optional badge label like Official.'),
    enabled: z.boolean().optional().describe('Whether to prerender this card page live. Defaults to true.'),
    themePreset: cardThemePresetSchema.optional().describe('Visual theme preset: minimal, glass, midnight, sunset, forest, or ocean.'),
    buttonStyle: cardButtonStyleSchema.optional().describe('Button shape: rounded, pill, or sharp.'),
    layout: cardLayoutSchema.optional().describe('Spacing layout: centered or compact.'),
    accentColor: z.string().optional().describe('Optional hex accent color like #6366f1, or empty string to reset.'),
    footerText: z.string().max(120).optional().describe('Optional footer text at the bottom of the card.'),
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

    const candidate = {
      ...base,
      slug: normalizedSlug,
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
        title: res.card.title,
        enabled: res.card.enabled,
        theme: res.card.theme.preset,
        linkCount: res.card.links.length,
        socialCount: res.card.socials.length,
      }
    }
    finally {
      saving.value = false
    }
  },
})

const hasActiveDomain = computed(() => Boolean(activeDomain.value))
useAgentTool(listCardsTool, { enabled: hasActiveDomain })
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
                <UBadge
                  :color="card.enabled ? 'success' : 'neutral'"
                  variant="soft"
                  size="xs"
                  :label="card.enabled ? '上线' : '草稿'"
                />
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
              <div class="flex items-center justify-between bg-zinc-900 px-4 py-2 text-[11px] font-mono text-zinc-400">
                <span>实时预渲染预览</span>
                <span class="truncate">{{ activeDomain }}/{{ draft.slug || 'slug' }}</span>
              </div>
              <div class="max-h-[640px] overflow-y-auto">
                <CardRenderer :card="draft" preview />
              </div>
            </div>
          </aside>
        </div>
      </div>
    </template>
  </UDashboardPanel>
</template>
