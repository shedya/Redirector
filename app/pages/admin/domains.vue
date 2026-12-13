<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import * as z from 'zod'
import {
  createDefaultDomainCustomPages,
  defaultWorkerNameForDomain,
  domainConfigInputSchema,
  type DomainAnalytics,
  type DomainCustomPages,
  type HomeMode,
} from '~~/shared/schemas/domain'
import {
  createDefaultDomainAnalytics,
  listEnabledAnalyticsProviders,
  resolveDomainAnalytics,
  sendPostHogTestEvent,
  type AnalyticsProviderId,
} from '~~/shared/utils/analytics'
import { extractErrorMessage, type EnrichedDomainItem } from '~/composables/useAdminState'

definePageMeta({ layout: 'admin' })
const { t } = useAdminI18n()
useHead({ title: computed(() => `${t('domains.title')} · Redirector`) })

const toast = useToast()
const {
  domains,
  activeDomain,
  hasDirectDeploy,
  canPublishDomain,
  systemDefaults,
  publishing,
  refreshDomains,
  selectDomain,
  publishActiveDomain,
} = useAdminState()

const modalOpen = ref(false)
const editingDomain = ref<string | null>(null)
const saving = ref(false)
const deletingDomain = ref<string | null>(null)
const clearExistingHook = ref(false)
const testingPosthog = ref(false)
const cfAccounts = ref<Array<{ id: string, name: string }>>([])
const loadingCfAccounts = ref(false)

async function loadCfAccounts() {
  if (!hasDirectDeploy.value) return
  loadingCfAccounts.value = true
  try {
    const res = await $fetch<{ ok: boolean, accounts: Array<{ id: string, name: string }> }>('/api/settings/cf-accounts')
    cfAccounts.value = res.accounts
  }
  catch (err) {
    toast.add({
      title: '读取 Cloudflare 账号列表失败',
      description: extractErrorMessage(err),
      color: 'error',
    })
  }
  finally {
    loadingCfAccounts.value = false
  }
}

const cfAccountSelectItems = computed(() => [
  { label: '自动匹配域名所属 Zone 账号（推荐 · 支持多账号）', value: '__auto__' },
  ...cfAccounts.value.map(a => ({
    label: `${a.name} (${a.id.slice(0, 8)}...)`,
    value: a.id,
  })),
])

const selectedDomainCfAccount = computed({
  get: () => formState.cfAccountId.trim() || '__auto__',
  set: (val: string) => {
    formState.cfAccountId = val === '__auto__' ? '' : val
  },
})

const formSchema = domainConfigInputSchema

type FormSchema = z.output<typeof formSchema>

const formState = reactive<{
  domain: string
  displayName: string
  workerName: string
  cfAccountId: string
  deployHookUrl: string
  webAnalyticsToken: string
  analytics: DomainAnalytics
  customPages: DomainCustomPages
  defaultRedirectStatus: 301 | 302 | 303 | 307 | 308
  homeMode: HomeMode
  homeRedirectUrl: string
  homeCardSlug: string
  cacheMaxAgeSeconds: number
}>({
  domain: '',
  displayName: '',
  workerName: '',
  cfAccountId: '',
  deployHookUrl: '',
  webAnalyticsToken: '',
  analytics: createDefaultDomainAnalytics(),
  customPages: createDefaultDomainCustomPages(),
  defaultRedirectStatus: 302,
  homeMode: 'landing',
  homeRedirectUrl: '',
  homeCardSlug: '',
  cacheMaxAgeSeconds: 60,
})

watch(() => formState.analytics.cloudflare.token, (token) => {
  formState.webAnalyticsToken = token
})

const POSTHOG_CLOUD_PRESETS = [
  { label: 'US Cloud', host: 'https://us.i.posthog.com' },
  { label: 'EU Cloud', host: 'https://eu.i.posthog.com' },
] as const

function setPosthogHost(host: string) {
  formState.analytics.posthog.apiHost = host
}

async function testPosthogConnection() {
  testingPosthog.value = true
  try {
    const res = await sendPostHogTestEvent(
      formState.analytics.posthog.apiKey,
      formState.analytics.posthog.apiHost,
      formState.domain || undefined,
    )
    toast.add({
      title: res.ok ? 'PostHog 测试事件已发送' : (res.blockedLikely ? '请求可能被拦截器屏蔽' : 'PostHog 测试失败'),
      description: res.message,
      color: res.ok ? 'success' : 'warning',
      duration: 6500,
    })
  }
  finally {
    testingPosthog.value = false
  }
}

function getDomainAnalyticsProviders(item: EnrichedDomainItem) {
  return listEnabledAnalyticsProviders(item.analytics, item.webAnalyticsToken)
}

const enabledFormProviders = computed(() => {
  return listEnabledAnalyticsProviders(formState.analytics, formState.analytics.cloudflare.token)
})

function analyticsBadgeColor(id: AnalyticsProviderId): 'warning' | 'primary' | 'info' | 'secondary' | 'success' | 'neutral' {
  switch (id) {
    case 'cloudflare':
      return 'warning'
    case 'posthog':
      return 'primary'
    case 'umami':
      return 'info'
    case 'plausible':
      return 'secondary'
    case 'ga4':
      return 'success'
    case 'customBeacon':
      return 'neutral'
  }
}

const homeModeItems = [
  { label: '默认简约着陆页 (landing · 可编辑标题/描述)', value: 'landing' },
  { label: '首页直接重定向 (redirect)', value: 'redirect' },
  { label: '首页展示指定聚合卡片 (card · 支持 json-render 自由编排)', value: 'card' },
  { label: '纯空白页 (blank · 极简空页面 + noindex)', value: 'blank' },
  { label: '直接返回 404 (404 · 不生成 index.html)', value: '404' },
]

const statusItems = [
  { label: '302 临时跳转（推荐，避免浏览器锁死缓存）', value: 302 },
  { label: '307 临时跳转（保留 HTTP 方法）', value: 307 },
  { label: '301 永久跳转（浏览器长期强缓存）', value: 301 },
  { label: '308 永久跳转', value: 308 },
]

function openCreateModal() {
  editingDomain.value = null
  clearExistingHook.value = false
  Object.assign(formState, {
    domain: '',
    displayName: '',
    workerName: '',
    cfAccountId: '',
    deployHookUrl: '',
    webAnalyticsToken: '',
    analytics: createDefaultDomainAnalytics(),
    customPages: createDefaultDomainCustomPages(),
    defaultRedirectStatus: systemDefaults.value.defaultRedirectStatus,
    homeMode: 'landing' as HomeMode,
    homeRedirectUrl: '',
    homeCardSlug: '',
    cacheMaxAgeSeconds: systemDefaults.value.defaultCacheMaxAgeSeconds,
  })
  modalOpen.value = true
  if (hasDirectDeploy.value && cfAccounts.value.length === 0) {
    loadCfAccounts()
  }
}

function openEditModal(item: EnrichedDomainItem) {
  editingDomain.value = item.domain
  clearExistingHook.value = false
  const resolvedAnalytics = resolveDomainAnalytics(item.analytics, item.webAnalyticsToken)
  const resolvedCustomPages: DomainCustomPages = {
    ...createDefaultDomainCustomPages(),
    ...(item.customPages ?? {}),
  }
  Object.assign(formState, {
    domain: item.domain,
    displayName: item.displayName,
    workerName: item.workerName || '',
    cfAccountId: item.cfAccountId || '',
    deployHookUrl: '',
    webAnalyticsToken: resolvedAnalytics.cloudflare.token,
    analytics: resolvedAnalytics,
    customPages: resolvedCustomPages,
    defaultRedirectStatus: item.defaultRedirectStatus,
    homeMode: item.homeMode,
    homeRedirectUrl: item.homeRedirectUrl || '',
    homeCardSlug: item.homeCardSlug || '',
    cacheMaxAgeSeconds: item.cacheMaxAgeSeconds,
  })
  modalOpen.value = true
  if (hasDirectDeploy.value && cfAccounts.value.length === 0) {
    loadCfAccounts()
  }
}

async function onSubmit(event: FormSubmitEvent<FormSchema>) {
  saving.value = true
  try {
    const resolvedAnalytics = resolveDomainAnalytics(
      event.data.analytics ?? formState.analytics,
      formState.analytics.cloudflare.token,
    )
    const payload = {
      ...event.data,
      webAnalyticsToken: resolvedAnalytics.cloudflare.token,
      analytics: resolvedAnalytics,
      customPages: { ...formState.customPages },
      // When editing: empty input keeps existing secret hook unless user explicitly checks clearExistingHook
      deployHookUrl: editingDomain.value
        ? (clearExistingHook.value
            ? ''
            : (formState.deployHookUrl.trim() ? formState.deployHookUrl.trim() : undefined))
        : (formState.deployHookUrl.trim() || undefined),
    }

    const res = await $fetch<{ domain: EnrichedDomainItem }>('/api/domains', {
      method: 'POST',
      body: payload,
    })

    await refreshDomains()
    selectDomain(res.domain.domain)
    modalOpen.value = false
    const updatedItem = domains.value.find(d => d.domain === res.domain.domain)
    const canDeployNow = updatedItem ? canPublishDomain(updatedItem) : canPublishDomain(res.domain)
    toast.add({
      title: editingDomain.value ? '域名配置已保存到 D1（待部署上线）' : '已添加新域名（待首次部署）',
      description: canDeployNow
        ? `${res.domain.domain} 存在未发布变更，请点击「立即一键部署」推送到 Cloudflare 边缘生效。`
        : `${res.domain.domain} 已保存；请先配置一键部署 Token 或 Deploy Hook 后推送上线。`,
      color: 'success',
      icon: 'i-lucide-check-circle',
      duration: 7000,
      actions: canDeployNow
        ? [{
            label: hasDirectDeploy.value ? '立即一键部署' : '立即触发发布',
            icon: 'i-lucide-rocket',
            color: 'primary',
            variant: 'solid',
            onClick: () => {
              void handleTriggerPublish(res.domain.domain)
            },
          }]
        : undefined,
    })
  }
  catch (err) {
    toast.add({
      title: '保存失败',
      description: extractErrorMessage(err),
      color: 'error',
    })
  }
  finally {
    saving.value = false
  }
}

async function handleDelete(domain: string) {
  if (!import.meta.client) return
  if (!window.confirm(`确定从域名列表中移除 "${domain}" 吗？（D1 中该域名原有的 routes/cards 记录会保留以便恢复）`)) {
    return
  }
  deletingDomain.value = domain
  try {
    await $fetch(`/api/domains/${encodeURIComponent(domain)}`, { method: 'DELETE' })
    await refreshDomains()
    toast.add({
      title: `已移除 ${domain}`,
      color: 'success',
    })
  }
  catch (err) {
    toast.add({
      title: '删除失败',
      description: extractErrorMessage(err),
      color: 'error',
    })
  }
  finally {
    deletingDomain.value = null
  }
}

async function handleTriggerPublish(domain: string) {
  selectDomain(domain)
  await publishActiveDomain()
}
</script>

<template>
  <UDashboardPanel id="admin-domains">
    <template #header>
      <UDashboardNavbar :title="t('domains.title')">
        <template #leading>
          <UDashboardSidebarCollapse />
        </template>
        <template #right>
          <UButton
            :label="t('domains.addDomain')"
            icon="i-lucide-plus"
            color="primary"
            size="sm"
            @click="openCreateModal"
          />
        </template>
      </UDashboardNavbar>
    </template>

    <template #body>
      <div class="mx-auto max-w-6xl space-y-5 p-6">
        <UAlert
          :color="hasDirectDeploy ? 'success' : 'info'"
          variant="subtle"
          :icon="hasDirectDeploy ? 'i-lucide-rocket' : 'i-lucide-lock'"
          :title="hasDirectDeploy ? '已开启一键直推部署（Pure Assets-Only · 0 公开额度）' : '多域名独立分发 · 支持一键直推或 Deploy Hook'"
          :description="
            hasDirectDeploy
              ? '点击任意域名的「一键部署」即可在 ~2 秒内直接生成并推送纯静态资产到 Cloudflare Worker，并自动绑定自定义域名（0 Worker 调用额度，无需手建 Git 项目）。'
              : '前往「系统设置」填入 Cloudflare API Token 即可开启全域名 2 秒一键直推部署；也可在此为单个域名单独配置 Workers Builds Deploy Hook。'
          "
        >
          <template v-if="!hasDirectDeploy" #actions>
            <UButton
              to="/admin/settings"
              :label="t('domains.configToken')"
              icon="i-lucide-settings"
              color="primary"
              size="xs"
            />
          </template>
        </UAlert>

        <div
          v-if="domains.length === 0"
          class="rounded-2xl border border-dashed border-default bg-elevated/60 p-10 text-center"
        >
          <p class="text-sm text-muted">
            {{ t('domains.emptyHint') }}
          </p>
        </div>

        <div v-else class="grid gap-4 md:grid-cols-2">
          <div
            v-for="item in domains"
            :key="item.domain"
            class="flex flex-col justify-between rounded-2xl border bg-elevated p-5 transition-colors"
            :class="item.domain === activeDomain ? 'border-primary ring-1 ring-primary/20' : 'border-default'"
          >
            <div class="space-y-3">
              <div class="flex items-start justify-between gap-3">
                <div class="min-w-0">
                  <div class="flex flex-wrap items-center gap-2">
                    <h3 class="truncate font-mono text-base font-semibold text-highlighted">
                      {{ item.domain }}
                    </h3>
                    <UBadge
                      v-if="item.domain === activeDomain"
                      color="primary"
                      variant="soft"
                      size="xs"
                      :label="t('domains.selected')"
                    />
                    <UBadge
                      v-if="item.hasUnpublishedChanges"
                      color="warning"
                      variant="subtle"
                      size="xs"
                      :label="t('badge.unpublished')"
                    />
                  </div>
                  <p class="mt-0.5 text-xs text-muted">
                    {{ item.displayName }}
                    <span> · Worker: {{ item.workerName || defaultWorkerNameForDomain(item.domain) }}</span>
                  </p>
                </div>

                <div class="flex shrink-0 items-center gap-1">
                  <UButton
                    icon="i-lucide-pencil"
                    color="neutral"
                    variant="ghost"
                    size="xs"
                    @click="openEditModal(item)"
                  />
                  <UButton
                    icon="i-lucide-trash-2"
                    color="error"
                    variant="ghost"
                    size="xs"
                    :loading="deletingDomain === item.domain"
                    @click="handleDelete(item.domain)"
                  />
                </div>
              </div>

              <div class="grid grid-cols-2 gap-2 rounded-xl border border-muted bg-default p-3 text-xs">
                <div>
                  <span class="text-muted">短链 / 卡片：</span>
                  <span class="font-mono font-medium text-highlighted">
                    {{ item.meta.routeCount }} / {{ item.meta.cardCount }}
                  </span>
                </div>
                <div>
                  <span class="text-muted">默认状态码：</span>
                  <span class="font-mono font-medium text-highlighted">{{ item.defaultRedirectStatus }}</span>
                </div>
                <div>
                  <span class="text-muted">首页模式：</span>
                  <span class="font-mono font-medium text-highlighted">{{ item.homeMode }}</span>
                </div>
                <div>
                  <span class="text-muted">静态缓存：</span>
                  <span class="font-mono font-medium text-highlighted">{{ item.cacheMaxAgeSeconds }}s</span>
                </div>
                <div class="col-span-2 flex flex-wrap items-center gap-1.5 border-t border-muted/70 pt-2">
                  <span class="text-muted">统计平台：</span>
                  <template v-if="getDomainAnalyticsProviders(item).length > 0">
                    <UBadge
                      v-for="provider in getDomainAnalyticsProviders(item)"
                      :key="provider.id"
                      :color="analyticsBadgeColor(provider.id)"
                      variant="subtle"
                      size="xs"
                      :label="provider.label"
                    />
                  </template>
                  <span v-else class="text-muted">未配置</span>
                </div>
              </div>

              <div class="flex items-center justify-between text-xs">
                <span class="text-muted">发布通道：</span>
                <span
                  v-if="hasDirectDeploy"
                  class="font-mono text-success"
                >
                  一键直推就绪 (Assets-Only)
                </span>
                <span
                  v-else-if="item.hasDeployHook"
                  class="font-mono text-success"
                >
                  Deploy Hook ({{ item.deployHookPreview }})
                </span>
                <span v-else class="text-warning">未配置（前往系统设置配 Token）</span>
              </div>
            </div>

            <div class="mt-4 flex items-center justify-between gap-2 border-t border-muted pt-3.5">
              <UButton
                v-if="item.domain !== activeDomain"
                label="切换到此域名"
                color="neutral"
                variant="outline"
                size="xs"
                @click="selectDomain(item.domain)"
              />
              <span v-else class="text-xs text-muted">
                Rev #{{ item.meta.revision }} (线上 #{{ item.meta.lastPublishedRevision }})
              </span>

              <UButton
                :label="item.hasUnpublishedChanges ? (hasDirectDeploy ? '立即一键部署' : '立即发布变更') : (hasDirectDeploy ? '一键部署' : '触发发布')"
                icon="i-lucide-rocket"
                color="primary"
                :variant="item.hasUnpublishedChanges ? 'solid' : 'soft'"
                size="xs"
                :loading="publishing && activeDomain === item.domain"
                :disabled="!canPublishDomain(item)"
                @click="handleTriggerPublish(item.domain)"
              />
            </div>
          </div>
        </div>
      </div>

      <UModal
        v-model:open="modalOpen"
        :title="editingDomain ? `编辑域名：${editingDomain}` : '添加管理域名'"
        description="配置域名根路径策略、着陆页/404 自定义内容、多平台统计接入与部署选项。"
        :ui="{ content: 'sm:max-w-2xl', footer: 'justify-end' }"
      >
        <template #body>
          <UForm
            id="domain-form"
            :schema="formSchema"
            :state="formState"
            class="space-y-4"
            @submit="onSubmit"
          >
            <div class="grid gap-4 sm:grid-cols-2">
              <UFormField name="domain" label="域名 Hostname" required>
                <UInput
                  v-model="formState.domain"
                  placeholder="btw.cx"
                  :disabled="Boolean(editingDomain)"
                  class="w-full font-mono"
                />
              </UFormField>

              <UFormField name="displayName" label="显示名称" required>
                <UInput
                  v-model="formState.displayName"
                  placeholder="主品牌短链站"
                  class="w-full"
                />
              </UFormField>
            </div>

            <div class="grid gap-4 sm:grid-cols-2">
              <UFormField
                name="workerName"
                label="Worker 名称"
                hint="留空自动生成"
                description="一键直推或 build:site 部署时使用的 Cloudflare Worker 名称。"
              >
                <UInput
                  v-model="formState.workerName"
                  :placeholder="formState.domain ? defaultWorkerNameForDomain(formState.domain) : 'redirector-btw-cx'"
                  class="w-full font-mono"
                />
              </UFormField>

              <UFormField name="cacheMaxAgeSeconds" label="静态卡片缓存 (秒)" hint="继承系统默认">
                <UInput
                  v-model.number="formState.cacheMaxAgeSeconds"
                  type="number"
                  :min="0"
                  :max="86400"
                  class="w-full font-mono"
                />
              </UFormField>
            </div>

            <UFormField
              name="cfAccountId"
              label="部署目标 Cloudflare 账号（支持多账号分布）"
              hint="留空自动按域名所属 Zone 匹配"
              description="若你的多个域名分布在不同 Cloudflare 账号下，留空即可自动定位该域名所在账号；也可在此下拉或手动指定 Account ID。"
            >
              <div class="space-y-2">
                <div v-if="hasDirectDeploy" class="flex items-center gap-2">
                  <USelect
                    v-model="selectedDomainCfAccount"
                    :items="cfAccountSelectItems"
                    value-key="value"
                    label-key="label"
                    class="flex-1"
                  />
                  <UButton
                    type="button"
                    icon="i-lucide-refresh-cw"
                    color="neutral"
                    variant="outline"
                    size="sm"
                    :loading="loadingCfAccounts"
                    @click="loadCfAccounts"
                  />
                </div>
                <UInput
                  v-model="formState.cfAccountId"
                  placeholder="留空自动按 Zone 匹配（或手动填 32 位 Account ID）"
                  class="w-full font-mono"
                />
              </div>
            </UFormField>

            <UFormField
              name="defaultRedirectStatus"
              label="默认跳转状态码（301 / 302 / 307 / 308）"
              description="作为新建短链、批量导入省略状态码及首页重定向模式的默认 HTTP 状态码（单条短链仍可独立自定义）。"
            >
              <USelect
                v-model="formState.defaultRedirectStatus"
                :items="statusItems"
                value-key="value"
                label-key="label"
                class="w-full"
              />
            </UFormField>

            <!-- Root Path & Custom Page Content -->
            <div class="space-y-4 rounded-xl border border-default bg-default/60 p-4">
              <div>
                <h4 class="flex items-center gap-1.5 text-sm font-semibold text-highlighted">
                  <UIcon name="i-lucide-layout-template" class="size-4 text-primary" />
                  根路径 (/) 与页面内容自定义
                </h4>
                <p class="mt-0.5 text-xs text-muted">
                  支持着陆页、直接重定向、聚合卡片、纯空白页或直接返回 404；下方可直接编辑着陆页与 404 页面文案。
                </p>
              </div>

              <UFormField name="homeMode" label="根路径 (/) 展示策略">
                <USelect
                  v-model="formState.homeMode"
                  :items="homeModeItems"
                  value-key="value"
                  label-key="label"
                  class="w-full"
                />
              </UFormField>

              <UFormField
                v-if="formState.homeMode === 'redirect'"
                name="homeRedirectUrl"
                label="首页重定向目标 URL"
                :description="`将使用上方默认状态码（${formState.defaultRedirectStatus}）执行根路径 / 跳转。`"
                required
              >
                <UInput
                  v-model="formState.homeRedirectUrl"
                  placeholder="https://example.com"
                  class="w-full font-mono"
                />
              </UFormField>

              <UFormField
                v-if="formState.homeMode === 'card'"
                name="homeCardSlug"
                label="首页展示的聚合卡片 Slug"
                description="填写后访问根路径 / 将直接渲染该聚合卡片（可在「聚合卡片页」使用 json-render 自由编排整页样式）。"
                required
              >
                <UInput
                  v-model="formState.homeCardSlug"
                  placeholder="links"
                  class="w-full font-mono"
                />
              </UFormField>

              <div
                v-if="formState.homeMode === 'landing'"
                class="grid gap-3 rounded-lg border border-muted bg-elevated/60 p-3 sm:grid-cols-2"
              >
                <UFormField
                  name="customPages.landingTitle"
                  label="着陆页主标题"
                  hint="留空用站点名"
                >
                  <UInput
                    v-model="formState.customPages.landingTitle"
                    :placeholder="formState.displayName || formState.domain || '站点标题'"
                    class="w-full"
                  />
                </UFormField>
                <UFormField
                  name="customPages.landingDescription"
                  label="着陆页副标题 / 简介"
                  hint="留空用默认文案"
                >
                  <UInput
                    v-model="formState.customPages.landingDescription"
                    placeholder="极速边缘短链与聚合入口"
                    class="w-full"
                  />
                </UFormField>
              </div>

              <UAlert
                v-else-if="formState.homeMode === 'blank'"
                color="neutral"
                variant="subtle"
                icon="i-lucide-square"
                title="纯空白页模式"
                description="根路径 / 将仅输出极简空 HTML（含 noindex, nofollow），不展示任何品牌文案与链接列表。"
              />

              <UAlert
                v-else-if="formState.homeMode === '404'"
                color="neutral"
                variant="subtle"
                icon="i-lucide-file-x-2"
                title="根路径直接返回 HTTP 404"
                description="发布时不会生成 /index.html，访客直接打开根域名将由 Cloudflare 边缘返回标准 HTTP 404 及下方自定义 404 页面。"
              />

              <!-- 404 Page Content Editor -->
              <div class="space-y-3 rounded-lg border border-muted bg-elevated/60 p-3">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <span class="text-xs font-medium text-highlighted">404 页面样式（始终返回 HTTP 404 状态码）</span>
                  <USelect
                    v-model="formState.customPages.notFoundMode"
                    :items="[
                      { label: '纯空白页 + 404 状态码（默认）', value: 'blank' },
                      { label: '自定义提示页 + 404 状态码', value: 'custom' },
                    ]"
                    value-key="value"
                    label-key="label"
                    size="xs"
                    class="w-60"
                  />
                </div>
                <p v-if="formState.customPages.notFoundMode === 'blank'" class="text-[11px] text-muted">
                  返回纯空白 HTML 且携带标准 HTTP 404 状态码（同时避免浏览器显示灰色错误提示页，不暴露任何文案）。
                </p>
                <template v-else>
                  <div class="grid gap-3 sm:grid-cols-2">
                    <UFormField name="customPages.notFoundTitle" label="404 主标题" hint="留空用默认">
                      <UInput
                        v-model="formState.customPages.notFoundTitle"
                        placeholder="链接不存在或已失效"
                        class="w-full"
                      />
                    </UFormField>
                    <UFormField name="customPages.notFoundDescription" label="404 说明文案" hint="留空用默认">
                      <UInput
                        v-model="formState.customPages.notFoundDescription"
                        placeholder="请检查访问的短链拼写是否正确。"
                        class="w-full"
                      />
                    </UFormField>
                  </div>
                  <UCheckbox
                    v-if="formState.homeMode !== '404'"
                    v-model="formState.customPages.notFoundShowHomeLink"
                    label="在 404 页面显示「返回首页」按钮"
                  />
                </template>
              </div>
            </div>

            <UFormField
              name="deployHookUrl"
              label="Workers Builds Deploy Hook URL（可选 · 仅未配一键部署 Token 时需要）"
              :description="editingDomain ? '出于安全考虑不回显已有密钥，留空表示保留原 Hook；填写新 URL 将覆盖。' : '若已在「系统设置」配置了 Cloudflare API Token，这里直接留空即可。'"
            >
              <UInput
                v-model="formState.deployHookUrl"
                type="password"
                placeholder="https://api.cloudflare.com/client/v4/workers/builds/deploy_hooks/..."
                :disabled="clearExistingHook"
                class="w-full font-mono"
              />
            </UFormField>

            <UCheckbox
              v-if="editingDomain"
              v-model="clearExistingHook"
              label="清除当前已保存的 Deploy Hook"
            />

            <!-- Multi-provider analytics section -->
            <div class="space-y-4 rounded-xl border border-default bg-default/60 p-4">
              <div class="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h4 class="flex items-center gap-1.5 text-sm font-semibold text-highlighted">
                    <UIcon name="i-lucide-bar-chart-3" class="size-4 text-primary" />
                    多平台统计接入（单域名覆盖 · 留空自动继承「系统设置」全局默认）
                  </h4>
                  <p class="mt-0.5 text-xs text-muted">
                    支持同时启用多个统计平台，留空的平台自动继承后台「系统设置」中的全局配置，全程 0 Worker 额度。
                  </p>
                </div>
                <UBadge
                  :color="enabledFormProviders.length > 0 ? 'success' : 'neutral'"
                  variant="subtle"
                  size="xs"
                  :label="enabledFormProviders.length > 0 ? `已启用 ${enabledFormProviders.length} 个` : '未配置'"
                />
              </div>

              <!-- 1. Cloudflare Web Analytics -->
              <div class="rounded-lg border border-muted bg-elevated/60 p-3">
                <UFormField
                  name="analytics.cloudflare.token"
                  label="Cloudflare Web Analytics Token"
                  hint="原生 Beacon"
                  description="填入后会在聚合卡片页和开启浏览器统计的短链静态页注入 CF Web Analytics Beacon（与旧版字段自动同步）。"
                >
                  <UInput
                    v-model="formState.analytics.cloudflare.token"
                    placeholder="例如 32 位十六进制 token"
                    class="w-full font-mono"
                  />
                </UFormField>
              </div>

              <!-- 2. PostHog -->
              <div class="space-y-3 rounded-lg border border-muted bg-elevated/60 p-3">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <span class="text-xs font-medium text-highlighted">PostHog（零 SDK 极速 Beacon · /i/v0/e/）</span>
                  <div class="flex flex-wrap items-center gap-1.5">
                    <UButton
                      v-for="preset in POSTHOG_CLOUD_PRESETS"
                      :key="preset.host"
                      type="button"
                      size="xs"
                      :label="preset.label"
                      :color="formState.analytics.posthog.apiHost.trim().replace(/\/+$/, '') === preset.host ? 'primary' : 'neutral'"
                      :variant="formState.analytics.posthog.apiHost.trim().replace(/\/+$/, '') === preset.host ? 'soft' : 'outline'"
                      @click="setPosthogHost(preset.host)"
                    />
                    <UButton
                      type="button"
                      size="xs"
                      color="neutral"
                      variant="soft"
                      icon="i-lucide-activity"
                      label="测试连通"
                      :loading="testingPosthog"
                      :disabled="!formState.analytics.posthog.apiKey.trim()"
                      @click="testPosthogConnection"
                    />
                  </div>
                </div>
                <div class="grid gap-3 sm:grid-cols-2">
                  <UFormField name="analytics.posthog.apiKey" label="Project API Key" hint="phc_...">
                    <UInput
                      v-model="formState.analytics.posthog.apiKey"
                      placeholder="phc_xxxxxxxxxxxxxxxxxxxx"
                      class="w-full font-mono"
                    />
                  </UFormField>
                  <UFormField name="analytics.posthog.apiHost" label="API Host" hint="支持自建反代">
                    <UInput
                      v-model="formState.analytics.posthog.apiHost"
                      placeholder="https://us.i.posthog.com"
                      class="w-full font-mono"
                    />
                  </UFormField>
                </div>
                <p class="text-[11px] leading-relaxed text-muted">
                  已内置标准 UUIDv7 <code class="font-mono">$session_id</code> / <code class="font-mono">$pageleave</code> 与设备来源属性，完整兼容 PostHog Web Analytics。请确保 US / EU 区域与控制台一致；浏览器广告拦截器可能会拦截 <code class="font-mono">posthog.com</code>（可填自建反代地址）；短链需勾选「浏览器统计」且保存后点击「一键部署」生效。
                </p>
              </div>

              <!-- 3. Umami -->
              <div class="space-y-3 rounded-lg border border-muted bg-elevated/60 p-3">
                <span class="block text-xs font-medium text-highlighted">Umami（Cloud / 自建）</span>
                <div class="grid gap-3 sm:grid-cols-2">
                  <UFormField name="analytics.umami.websiteId" label="Website ID">
                    <UInput
                      v-model="formState.analytics.umami.websiteId"
                      placeholder="例如 94db1cb1-74f4-4a40-ad6c-962362670409"
                      class="w-full font-mono"
                    />
                  </UFormField>
                  <UFormField name="analytics.umami.scriptUrl" label="Script URL">
                    <UInput
                      v-model="formState.analytics.umami.scriptUrl"
                      placeholder="https://cloud.umami.is/script.js"
                      class="w-full font-mono"
                    />
                  </UFormField>
                </div>
              </div>

              <!-- 4. Plausible -->
              <div class="space-y-3 rounded-lg border border-muted bg-elevated/60 p-3">
                <span class="block text-xs font-medium text-highlighted">Plausible（Cloud / 自建）</span>
                <div class="grid gap-3 sm:grid-cols-2">
                  <UFormField name="analytics.plausible.domain" label="Plausible Domain" hint="填域名即启用">
                    <UInput
                      v-model="formState.analytics.plausible.domain"
                      placeholder="go.example.com"
                      class="w-full font-mono"
                    />
                  </UFormField>
                  <UFormField name="analytics.plausible.scriptUrl" label="Script URL">
                    <UInput
                      v-model="formState.analytics.plausible.scriptUrl"
                      placeholder="https://plausible.io/js/script.js"
                      class="w-full font-mono"
                    />
                  </UFormField>
                </div>
              </div>

              <!-- 5. GA4 & 6. Custom Beacon Webhook -->
              <div class="grid gap-3 sm:grid-cols-2">
                <div class="rounded-lg border border-muted bg-elevated/60 p-3">
                  <UFormField
                    name="analytics.ga4.measurementId"
                    label="Google Analytics 4 (GA4)"
                    hint="G-XXXXXXXXXX"
                  >
                    <UInput
                      v-model="formState.analytics.ga4.measurementId"
                      placeholder="G-XXXXXXXXXX"
                      class="w-full font-mono"
                    />
                  </UFormField>
                </div>

                <div class="rounded-lg border border-muted bg-elevated/60 p-3">
                  <UFormField
                    name="analytics.customBeacon.endpointUrl"
                    label="Custom Beacon Webhook"
                    hint="sendBeacon JSON"
                  >
                    <UInput
                      v-model="formState.analytics.customBeacon.endpointUrl"
                      placeholder="https://collector.example.com/ingest"
                      class="w-full font-mono"
                    />
                  </UFormField>
                </div>
              </div>
              <p class="text-[11px] text-muted">
                Custom Beacon Webhook 通过 <code class="font-mono">navigator.sendBeacon</code> 发送 JSON POST，可直接对接 Matomo、Rybbit、Tinybird 或自建采集服务。
              </p>
            </div>
          </UForm>
        </template>

        <template #footer="{ close }">
          <UButton
            label="取消"
            color="neutral"
            variant="outline"
            @click="close"
          />
          <UButton
            type="submit"
            form="domain-form"
            label="保存域名配置"
            :loading="saving"
          />
        </template>
      </UModal>
    </template>
  </UDashboardPanel>
</template>
