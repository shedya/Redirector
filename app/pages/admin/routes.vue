<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import * as z from 'zod'
import {
  CF_MAX_DYNAMIC_REDIRECTS,
  CF_MAX_STATIC_REDIRECTS,
  isDynamicRedirectSource,
  isTrackableStaticSource,
  normalizeRouteSource,
  type RedirectStatus,
} from '~~/shared/schemas/common'
import {
  redirectRuleInputSchema,
  type DomainRoutesFile,
  type RedirectRule,
} from '~~/shared/schemas/route'
import { generateRandomRouteSource } from '~~/shared/utils/random-slug'
import { extractErrorMessage } from '~/composables/useAdminState'

definePageMeta({ layout: 'admin' })
const { t } = useAdminI18n()
useHead({ title: computed(() => `${t('routes.title')} · Redirector`) })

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
const dirty = ref(false)
const etag = ref<string | null>(null)
const routes = ref<RedirectRule[]>([])
const searchQuery = ref('')
const filterStatus = ref<'all' | 'enabled' | 'disabled' | 'dynamic' | 'tracked' | '301' | '302' | '307' | '308'>('all')

const editModalOpen = ref(false)
const bulkModalOpen = ref(false)
const editingId = ref<string | null>(null)
const bulkText = ref('')
const bulkDefaultStatus = ref<RedirectStatus>(302)

const ruleFormSchema = redirectRuleInputSchema
type RuleFormSchema = z.output<typeof ruleFormSchema>

const ruleForm = reactive<{
  id?: string
  source: string
  target: string
  status: RedirectStatus
  enabled: boolean
  trackClicks: boolean
  note: string
  tagsText: string
  expiresAt: string
}>({
  source: '',
  target: '',
  status: 302,
  enabled: true,
  trackClicks: false,
  note: '',
  tagsText: '',
  expiresAt: '',
})

const isRuleFormUntrackable = computed(() => !isTrackableStaticSource(ruleForm.source))

watch(isRuleFormUntrackable, (disallow) => {
  if (disallow && ruleForm.trackClicks) {
    ruleForm.trackClicks = false
  }
})

const ruleFormStateForZod = computed(() => ({
  id: ruleForm.id,
  source: ruleForm.source,
  target: ruleForm.target,
  status: ruleForm.status,
  enabled: ruleForm.enabled,
  trackClicks: isRuleFormUntrackable.value ? false : ruleForm.trackClicks,
  note: ruleForm.note,
  tags: ruleForm.tagsText
    .split(/[,，]/)
    .map(t => t.trim())
    .filter(Boolean),
  expiresAt: ruleForm.expiresAt.trim() ? ruleForm.expiresAt.trim() : null,
}))

const quickStatusCodes: Array<{ value: 301 | 302 | 307 | 308, label: string, hint: string }> = [
  { value: 301, label: '301', hint: '永久' },
  { value: 302, label: '302', hint: '临时' },
  { value: 307, label: '307', hint: '临时保方法' },
  { value: 308, label: '308', hint: '永久保方法' },
]

const statusOptions = [
  { label: '302 临时跳转（推荐）', value: 302 },
  { label: '301 永久跳转（浏览器强缓存）', value: 301 },
  { label: '307 临时跳转（保留 HTTP 方法）', value: 307 },
  { label: '308 永久跳转（保留 HTTP 方法）', value: 308 },
  { label: '303 See Other', value: 303 },
]

const inlineStatusOptions = [
  { label: '301', value: 301 },
  { label: '302', value: 302 },
  { label: '307', value: 307 },
  { label: '308', value: 308 },
  { label: '303', value: 303 },
]

const filterOptions = [
  { label: '全部规则', value: 'all' },
  { label: '仅已启用', value: 'enabled' },
  { label: '仅已停用', value: 'disabled' },
  { label: '仅开启统计', value: 'tracked' },
  { label: '仅动态通配', value: 'dynamic' },
  { label: '仅 301 永久', value: '301' },
  { label: '仅 302 临时', value: '302' },
  { label: '仅 307 保方法', value: '307' },
  { label: '仅 308 永久保方法', value: '308' },
]

async function loadRoutes() {
  if (!activeDomain.value) {
    routes.value = []
    etag.value = null
    dirty.value = false
    return
  }
  loading.value = true
  try {
    const res = await $fetch<{
      data: DomainRoutesFile
      etag: string | null
    }>(`/api/domains/${encodeURIComponent(activeDomain.value)}/routes`)
    routes.value = res.data.routes
    etag.value = res.etag
    dirty.value = false
  }
  catch (err) {
    toast.add({
      title: '加载短链失败',
      description: extractErrorMessage(err),
      color: 'error',
    })
  }
  finally {
    loading.value = false
  }
}

watch(activeDomain, () => {
  bulkDefaultStatus.value = activeDomainItem.value?.defaultRedirectStatus ?? 302
  loadRoutes()
}, { immediate: true })

function isExpired(rule: RedirectRule): boolean {
  if (!rule.expiresAt) return false
  const ms = Date.parse(rule.expiresAt)
  return !Number.isNaN(ms) && ms <= Date.now()
}

const enabledStaticCount = computed(() => {
  return routes.value.filter(r => r.enabled && !isExpired(r) && !isDynamicRedirectSource(r.source)).length
})

const hasEnabledTrackedRoutes = computed(() => {
  return routes.value.some(r => r.enabled && !isExpired(r) && r.trackClicks && isTrackableStaticSource(r.source))
})

const enabledDynamicCount = computed(() => {
  const userDynamic = routes.value.filter(r => r.enabled && !isExpired(r) && isDynamicRedirectSource(r.source)).length
  return userDynamic + (hasEnabledTrackedRoutes.value ? 1 : 0)
})

const filteredRoutes = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  return routes.value.filter((rule) => {
    if (filterStatus.value === 'enabled' && !rule.enabled) return false
    if (filterStatus.value === 'disabled' && rule.enabled) return false
    if (filterStatus.value === 'dynamic' && !isDynamicRedirectSource(rule.source)) return false
    if (filterStatus.value === 'tracked' && !rule.trackClicks) return false
    if (
      (filterStatus.value === '301' || filterStatus.value === '302' || filterStatus.value === '307' || filterStatus.value === '308')
      && String(rule.status) !== filterStatus.value
    ) {
      return false
    }

    if (!q) return true
    return (
      rule.source.toLowerCase().includes(q)
      || rule.target.toLowerCase().includes(q)
      || (rule.note || '').toLowerCase().includes(q)
      || rule.tags.some(t => t.toLowerCase().includes(q))
    )
  })
})

function randomizeRouteSource() {
  const trimmed = ruleForm.source.trim()
  // Keep folder prefix when user typed something ending with `/` (e.g. `/promo/` -> `/promo/k7m2xp`)
  const prefix = trimmed.length > 1 && trimmed.endsWith('/') ? trimmed.slice(0, -1) : ''
  ruleForm.source = generateRandomRouteSource({
    length: 6,
    prefix,
    existingSources: routes.value.filter(r => r.id !== editingId.value).map(r => r.source),
  })
}

function openCreateModal() {
  editingId.value = null
  Object.assign(ruleForm, {
    id: undefined,
    source: '/',
    target: 'https://',
    status: activeDomainItem.value?.defaultRedirectStatus ?? 302,
    enabled: true,
    trackClicks: false,
    note: '',
    tagsText: '',
    expiresAt: '',
  })
  editModalOpen.value = true
}

function openEditModal(rule: RedirectRule) {
  editingId.value = rule.id
  Object.assign(ruleForm, {
    id: rule.id,
    source: rule.source,
    target: rule.target,
    status: rule.status,
    enabled: rule.enabled,
    trackClicks: Boolean(rule.trackClicks),
    note: rule.note || '',
    tagsText: rule.tags.join(', '),
    expiresAt: rule.expiresAt || '',
  })
  editModalOpen.value = true
}

function onSubmitRule(event: FormSubmitEvent<RuleFormSchema>) {
  const now = new Date().toISOString()
  const normalizedSource = normalizeRouteSource(event.data.source)

  // Check duplicate in local draft list
  const duplicate = routes.value.find(
    r => r.id !== editingId.value && normalizeRouteSource(r.source).toLowerCase() === normalizedSource.toLowerCase(),
  )
  if (duplicate) {
    toast.add({
      title: '源路径重复',
      description: `已存在相同源路径 "${normalizedSource}"`,
      color: 'error',
    })
    return
  }

  if (editingId.value) {
    const idx = routes.value.findIndex(r => r.id === editingId.value)
    if (idx >= 0) {
      const prev = routes.value[idx]!
      routes.value[idx] = {
        ...prev,
        ...event.data,
        id: prev.id,
        source: normalizedSource,
        updatedAt: now,
      }
    }
  }
  else {
    const id = typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().slice(0, 12)
      : `r_${Date.now().toString(36)}`
    routes.value.unshift({
      ...event.data,
      id,
      source: normalizedSource,
      createdAt: now,
      updatedAt: now,
    })
  }

  dirty.value = true
  editModalOpen.value = false
}

function toggleRuleEnabled(rule: RedirectRule, nextVal: boolean) {
  rule.enabled = nextVal
  dirty.value = true
}

function updateRuleStatus(rule: RedirectRule, nextStatus: RedirectStatus) {
  if (rule.status === nextStatus) return
  rule.status = nextStatus
  rule.updatedAt = new Date().toISOString()
  dirty.value = true
}

function removeRule(id: string) {
  routes.value = routes.value.filter(r => r.id !== id)
  dirty.value = true
}

function handleBulkImport() {
  const lines = bulkText.value
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(l => l && !l.startsWith('#'))

  if (lines.length === 0) {
    toast.add({ title: '未检测到可导入的规则行', color: 'warning' })
    return
  }

  const now = new Date().toISOString()
  const existingSources = new Set(routes.value.map(r => normalizeRouteSource(r.source).toLowerCase()))
  let added = 0
  const errors: string[] = []

  for (const [idx, line] of lines.entries()) {
    const parts = line.split(/[\s,]+/).filter(Boolean)
    if (parts.length < 2) {
      errors.push(`第 ${idx + 1} 行格式错误：需要 "<source> <target> [301|302|307|308]"`)
      continue
    }
    const rawSource = parts[0]!
    const rawTarget = parts[1]!
    const rawStatus = parts[2] ? Number(parts[2]) : bulkDefaultStatus.value

    const parsed = redirectRuleInputSchema.safeParse({
      source: rawSource,
      target: rawTarget,
      status: rawStatus,
      enabled: true,
      note: '批量导入',
      tags: [],
      expiresAt: null,
    })
    if (!parsed.success) {
      errors.push(`第 ${idx + 1} 行 (${rawSource}): ${parsed.error.issues[0]?.message}`)
      continue
    }

    const key = parsed.data.source.toLowerCase()
    if (existingSources.has(key)) {
      errors.push(`第 ${idx + 1} 行 (${parsed.data.source}): 源路径已存在，已跳过`)
      continue
    }
    existingSources.add(key)

    routes.value.push({
      ...parsed.data,
      id: `imp_${Date.now().toString(36)}_${idx}`,
      createdAt: now,
      updatedAt: now,
    })
    added++
  }

  if (added > 0) {
    dirty.value = true
    bulkModalOpen.value = false
    bulkText.value = ''
    toast.add({
      title: `已导入 ${added} 条规则到草稿`,
      description: errors.length > 0 ? `另有 ${errors.length} 行被跳过` : '请点击「保存到 D1」持久化',
      color: errors.length > 0 ? 'warning' : 'success',
    })
  }
  else {
    toast.add({
      title: '未能导入任何规则',
      description: errors.slice(0, 2).join('；'),
      color: 'error',
    })
  }
}

async function persistRoutesToD1(signal?: AbortSignal) {
  if (!activeDomain.value) return null
  saving.value = true
  try {
    const res = await $fetch<{
      data: DomainRoutesFile
      etag: string
      warnings: string[]
    }>(`/api/domains/${encodeURIComponent(activeDomain.value)}/routes`, {
      method: 'PUT',
      signal,
      body: {
        routes: routes.value,
        etag: etag.value,
      },
    })

    routes.value = res.data.routes
    etag.value = res.etag
    dirty.value = false
    await refreshDomains()

    toast.add({
      title: '短链配置已保存到 D1（待推送部署）',
      description: res.warnings.length > 0
        ? `已保存（提示：${res.warnings[0]}）。需推送部署后才会在线上生效。`
        : '修改已存入 D1，点击「立即一键部署」或完成全部调整后在顶部一键推送上线。',
      color: 'success',
      icon: 'i-lucide-save',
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
    return res
  }
  catch (err) {
    toast.add({
      title: '保存失败',
      description: extractErrorMessage(err),
      color: 'error',
    })
    throw err
  }
  finally {
    saving.value = false
  }
}

async function saveAllToD1() {
  try {
    await persistRoutesToD1()
  }
  catch {
    // Error toast is already displayed by persistRoutesToD1
  }
}

async function copyShortUrl(source: string) {
  if (!import.meta.client || !activeDomain.value) return
  const full = `https://${activeDomain.value}${source}`
  await navigator.clipboard.writeText(full)
  toast.add({ title: '已复制短链', description: full, color: 'success', duration: 2000 })
}
</script>

<template>
  <UDashboardPanel id="admin-routes">
    <template #header>
      <UDashboardNavbar :title="t('routes.title')">
        <template #leading>
          <UDashboardSidebarCollapse />
        </template>

        <template #right>
          <div class="flex items-center gap-2">
            <UButton
              :label="t('routes.bulkImport')"
              icon="i-lucide-upload"
              color="neutral"
              variant="outline"
              size="sm"
              :disabled="!activeDomain"
              @click="bulkModalOpen = true"
            />
            <UButton
              :label="t('routes.addRule')"
              icon="i-lucide-plus"
              color="neutral"
              variant="outline"
              size="sm"
              :disabled="!activeDomain"
              @click="openCreateModal"
            />
            <UButton
              :label="t('common.saveD1')"
              icon="i-lucide-save"
              :color="dirty ? 'primary' : 'neutral'"
              :variant="dirty ? 'solid' : 'soft'"
              size="sm"
              :loading="saving"
              :disabled="!activeDomain || !dirty"
              @click="saveAllToD1"
            />
            <UButton
              v-if="activeDomainItem?.hasUnpublishedChanges && !dirty"
              :label="t('common.publishChanges')"
              icon="i-lucide-rocket"
              color="primary"
              size="sm"
              :loading="publishing"
              :disabled="!canPublishActiveDomain"
              @click="publishActiveDomain"
            />
          </div>
        </template>
      </UDashboardNavbar>

      <UDashboardToolbar>
        <template #left>
          <UInput
            v-model="searchQuery"
            icon="i-lucide-search"
            :placeholder="t('routes.searchPlaceholder')"
            size="sm"
            class="w-64 sm:w-80"
          />
          <USelect
            v-model="filterStatus"
            :items="filterOptions"
            value-key="value"
            label-key="label"
            size="sm"
            class="w-44"
          />
        </template>

        <template #right>
          <div class="flex items-center gap-2 text-xs text-muted">
            <UBadge
              color="neutral"
              variant="subtle"
              class="font-mono"
              :label="`静态 ${enabledStaticCount}/${CF_MAX_STATIC_REDIRECTS}`"
            />
            <UTooltip
              :text="hasEnabledTrackedRoutes
                ? '已开启浏览器点击统计：系统自动占用 1 条动态兜底规则（/_r/* → /_d/:splat 307），让静态短链保持满血 2,000 配额。'
                : `动态通配规则配额（上限 ${CF_MAX_DYNAMIC_REDIRECTS} 条）`"
            >
              <span class="inline-flex cursor-help">
                <UBadge
                  :color="hasEnabledTrackedRoutes ? 'info' : 'neutral'"
                  variant="subtle"
                  class="font-mono"
                  :label="hasEnabledTrackedRoutes
                    ? `动态 ${enabledDynamicCount}/${CF_MAX_DYNAMIC_REDIRECTS} (含/_r/*)`
                    : `动态 ${enabledDynamicCount}/${CF_MAX_DYNAMIC_REDIRECTS}`"
                />
              </span>
            </UTooltip>
            <UButton
              icon="i-lucide-refresh-cw"
              color="neutral"
              variant="ghost"
              size="xs"
              :loading="loading"
              @click="loadRoutes"
            />
          </div>
        </template>
      </UDashboardToolbar>
    </template>

    <template #body>
      <div class="mx-auto max-w-6xl space-y-4 p-6">
        <UAlert
          v-if="!activeDomain"
          color="warning"
          variant="subtle"
          icon="i-lucide-globe"
          title="请先在「域名与 Hook」中添加或选择一个管理域名"
        />

        <UAlert
          v-else-if="dirty"
          color="primary"
          variant="subtle"
          icon="i-lucide-edit-3"
          title="当前列表有未保存的本地更改"
          description="可继续增删改多条规则，完成后点击右上角「保存到 D1」统一写入（带版本号防并发覆盖校验）。"
        />

        <div
          v-if="activeDomain && !loading && filteredRoutes.length === 0"
          class="rounded-2xl border border-dashed border-default bg-elevated/60 p-10 text-center"
        >
          <p class="text-sm text-muted">
            {{ routes.length === 0 ? '该域名还没有配置任何短链跳转规则。' : '没有匹配当前筛选条件的规则。' }}
          </p>
          <div v-if="routes.length === 0" class="mt-4">
            <UButton
              label="新增第一条短链"
              icon="i-lucide-plus"
              size="sm"
              @click="openCreateModal"
            />
          </div>
        </div>

        <div v-else-if="activeDomain" class="overflow-hidden rounded-2xl border border-default bg-elevated">
          <div class="divide-y divide-muted">
            <div
              v-for="rule in filteredRoutes"
              :key="rule.id"
              class="flex flex-col gap-3 px-4 py-3.5 transition-colors hover:bg-muted/40 sm:flex-row sm:items-center sm:justify-between"
            >
              <div class="min-w-0 flex-1 space-y-1">
                <div class="flex flex-wrap items-center gap-2">
                  <span class="sr-only">{{ rule.source }}</span>
                  <button
                    type="button"
                    class="font-mono text-sm font-semibold text-highlighted hover:text-primary"
                    title="点击复制完整短链"
                    @click="copyShortUrl(rule.source)"
                  >
                    {{ rule.source }}
                  </button>

                  <USelect
                    :model-value="rule.status"
                    :items="inlineStatusOptions"
                    value-key="value"
                    label-key="label"
                    size="xs"
                    :color="rule.status === 301 || rule.status === 308 ? 'warning' : 'info'"
                    variant="subtle"
                    :highlight="rule.status === 301 || rule.status === 308"
                    :aria-label="`修改 ${rule.source} 状态码`"
                    class="w-20 font-mono"
                    @update:model-value="val => updateRuleStatus(rule, Number(val) as RedirectStatus)"
                  />

                  <UBadge
                    v-if="rule.trackClicks"
                    color="success"
                    variant="soft"
                    size="xs"
                    label="浏览器统计"
                  />

                  <UBadge
                    v-if="isDynamicRedirectSource(rule.source)"
                    color="secondary"
                    variant="soft"
                    size="xs"
                    label="动态通配"
                  />

                  <UBadge
                    v-if="isExpired(rule)"
                    color="error"
                    variant="soft"
                    size="xs"
                    label="已过期（构建将忽略）"
                  />

                  <UBadge
                    v-for="tag in rule.tags"
                    :key="tag"
                    color="neutral"
                    variant="outline"
                    size="xs"
                    :label="tag"
                  />
                </div>

                <div class="flex items-center gap-2 text-xs text-muted">
                  <UIcon name="i-lucide-corner-down-right" class="size-3.5 shrink-0" />
                  <a
                    :href="rule.target"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="truncate font-mono hover:text-highlighted hover:underline"
                  >
                    {{ rule.target }}
                  </a>
                </div>

                <p v-if="rule.note || rule.expiresAt" class="text-xs text-dimmed">
                  <span v-if="rule.note">{{ rule.note }}</span>
                  <span v-if="rule.note && rule.expiresAt"> · </span>
                  <span v-if="rule.expiresAt">过期时间：{{ new Date(rule.expiresAt).toLocaleString('zh-CN', { hour12: false }) }}</span>
                </p>
              </div>

              <div class="flex shrink-0 items-center gap-2">
                <USwitch
                  :model-value="rule.enabled"
                  size="sm"
                  @update:model-value="val => toggleRuleEnabled(rule, Boolean(val))"
                />
                <UButton
                  icon="i-lucide-copy"
                  color="neutral"
                  variant="ghost"
                  size="xs"
                  title="复制完整短链"
                  @click="copyShortUrl(rule.source)"
                />
                <UButton
                  icon="i-lucide-pencil"
                  color="neutral"
                  variant="ghost"
                  size="xs"
                  title="编辑"
                  @click="openEditModal(rule)"
                />
                <UButton
                  icon="i-lucide-trash-2"
                  color="error"
                  variant="ghost"
                  size="xs"
                  title="删除"
                  @click="removeRule(rule.id)"
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Create / Edit Rule Modal -->
      <UModal
        v-model:open="editModalOpen"
        :title="editingId ? '编辑短链跳转' : '新增短链跳转'"
        description="支持自定义路径或一键随机短码；勾选统计则浏览器直接 200 访问静态统计页上报多平台统计后跳转，curl 始终原生 301/302/307/308；满血 2,000 静态配额。"
        :ui="{ footer: 'justify-end' }"
      >
        <template #body>
          <UForm
            id="route-rule-form"
            :schema="ruleFormSchema"
            :state="ruleFormStateForZod"
            class="space-y-4"
            @submit="onSubmitRule"
          >
            <UFormField
              name="source"
              label="源路径"
              required
              description="自定义静态路径（如 /gh）、通配（/go/*），或点右侧「随机」生成 6 位无歧义短码（先输入 /promo/ 再点随机可保留前缀）。禁止使用 /admin、/api、/_r、/_d。"
            >
              <div class="flex items-center gap-2">
                <UInput
                  v-model="ruleForm.source"
                  placeholder="/promo"
                  class="flex-1 font-mono"
                />
                <UButton
                  type="button"
                  label="随机"
                  icon="i-lucide-shuffle"
                  color="neutral"
                  variant="outline"
                  size="md"
                  @click="randomizeRouteSource"
                />
              </div>
            </UFormField>

            <UFormField
              name="target"
              label="目标地址"
              required
              description="支持完整 https:// URL（动态规则可用 :splat / :param）或站内相对路径（如 /links）。"
            >
              <UInput
                v-model="ruleForm.target"
                placeholder="https://example.com/campaign"
                class="w-full font-mono"
              />
            </UFormField>

            <div class="grid gap-4 sm:grid-cols-2">
              <UFormField name="status" label="HTTP 状态码">
                <div class="space-y-2">
                  <div class="grid grid-cols-4 gap-1.5">
                    <UButton
                      v-for="item in quickStatusCodes"
                      :key="item.value"
                      type="button"
                      size="xs"
                      :color="ruleForm.status === item.value ? (item.value === 301 || item.value === 308 ? 'warning' : 'primary') : 'neutral'"
                      :variant="ruleForm.status === item.value ? 'solid' : 'outline'"
                      class="justify-center font-mono"
                      :title="`${item.label} · ${item.hint}`"
                      @click="ruleForm.status = item.value"
                    >
                      {{ item.label }}
                    </UButton>
                  </div>
                  <USelect
                    v-model="ruleForm.status"
                    :items="statusOptions"
                    value-key="value"
                    label-key="label"
                    class="w-full"
                  />
                </div>
              </UFormField>

              <UFormField name="expiresAt" label="自动过期时间" hint="可选 ISO 格式">
                <UInput
                  v-model="ruleForm.expiresAt"
                  placeholder="2027-01-01T00:00:00Z"
                  class="w-full font-mono"
                />
              </UFormField>
            </div>

            <UAlert
              v-if="ruleForm.status === 301 || ruleForm.status === 308"
              color="warning"
              variant="subtle"
              icon="i-lucide-alert-triangle"
              title="301/308 永久跳转提醒"
              description="Cloudflare _headers 不会覆盖 _redirects 响应头，浏览器会长期强缓存 301/308。如果未来可能修改目标地址，建议使用 302 或 307。"
            />

            <UFormField name="note" label="备注说明" hint="仅后台可见">
              <UInput
                v-model="ruleForm.note"
                placeholder="例如：2026 春季社媒投放短链"
                class="w-full"
              />
            </UFormField>

            <UFormField name="tags" label="标签" hint="逗号分隔">
              <UInput
                v-model="ruleForm.tagsText"
                placeholder="social, campaign"
                class="w-full"
              />
            </UFormField>

            <div class="space-y-2.5 rounded-xl border border-muted bg-default p-3.5">
              <UCheckbox v-model="ruleForm.enabled" label="启用此跳转规则" />
              <UCheckbox
                v-model="ruleForm.trackClicks"
                :disabled="isRuleFormUntrackable"
                label="开启浏览器点击统计（浏览器直接 200 上报多平台统计后跳转；curl 始终原生 301/302/307/308）"
                description="仅静态短链可用（不含根路径 /、通配规则或 .html/index 路径）。支持 Cloudflare Web Analytics / PostHog / Umami / Plausible / GA4 / 自定义 Beacon 多平台统计；保留满血 2,000 静态配额并仅共享 1 条 /_r/* 动态兜底槽位，全程 0 Worker 额度。"
              />
            </div>
          </UForm>
        </template>

        <template #footer="{ close }">
          <UButton label="取消" color="neutral" variant="outline" @click="close" />
          <UButton type="submit" form="route-rule-form" label="加入草稿列表" />
        </template>
      </UModal>

      <!-- Bulk Import Modal -->
      <UModal
        v-model:open="bulkModalOpen"
        title="批量导入跳转规则"
        description="每行一条，支持标准 _redirects 空格格式或 CSV 逗号格式：<源路径> <目标URL> [301|302|307|308]"
        :ui="{ footer: 'justify-end' }"
      >
        <template #body>
          <div class="space-y-3">
            <UFormField
              label="省略状态码时的默认状态码"
              description="当导入行未显式填写第 3 列状态码时，将自动套用此 HTTP 状态码。"
            >
              <USelect
                v-model="bulkDefaultStatus"
                :items="statusOptions"
                value-key="value"
                label-key="label"
                class="w-full"
              />
            </UFormField>
            <UTextarea
              v-model="bulkText"
              :rows="8"
              placeholder="/gh https://github.com/shedya/Redirector 302&#10;/blog https://blog.example.com 301&#10;/api-v2 https://api.example.com/v2 307&#10;/brand https://brand.example.com 308&#10;/docs/* https://developers.cloudflare.com/:splat"
              class="w-full font-mono text-xs"
            />
            <p class="text-xs text-muted">
              以 <code class="font-mono">#</code> 开头的注释行会自动忽略；重复路径或非法格式会被跳过并提示。
            </p>
          </div>
        </template>

        <template #footer="{ close }">
          <UButton label="取消" color="neutral" variant="outline" @click="close" />
          <UButton label="解析并导入草稿" icon="i-lucide-upload" @click="handleBulkImport" />
        </template>
      </UModal>
    </template>
  </UDashboardPanel>
</template>
