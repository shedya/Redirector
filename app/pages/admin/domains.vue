<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import * as z from 'zod'
import { domainConfigInputSchema, type DomainAnalytics } from '~~/shared/schemas/domain'
import {
  createDefaultDomainAnalytics,
  listEnabledAnalyticsProviders,
  resolveDomainAnalytics,
  type AnalyticsProviderId,
} from '~~/shared/utils/analytics'
import { extractErrorMessage, type EnrichedDomainItem } from '~/composables/useAdminState'

definePageMeta({ layout: 'admin' })
useHead({ title: '域名与 Deploy Hook · Redirector' })

const toast = useToast()
const {
  domains,
  activeDomain,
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

const formSchema = domainConfigInputSchema

type FormSchema = z.output<typeof formSchema>

const formState = reactive<{
  domain: string
  displayName: string
  workerName: string
  deployHookUrl: string
  webAnalyticsToken: string
  analytics: DomainAnalytics
  defaultRedirectStatus: 301 | 302 | 303 | 307 | 308
  homeMode: 'landing' | 'redirect' | 'card'
  homeRedirectUrl: string
  homeCardSlug: string
  cacheMaxAgeSeconds: number
}>({
  domain: '',
  displayName: '',
  workerName: '',
  deployHookUrl: '',
  webAnalyticsToken: '',
  analytics: createDefaultDomainAnalytics(),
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
  { label: '默认简约着陆页 (landing)', value: 'landing' },
  { label: '首页直接重定向 (redirect)', value: 'redirect' },
  { label: '首页展示指定聚合卡片 (card)', value: 'card' },
]

const statusItems = [
  { label: '302 临时跳转（推荐，避免浏览器锁死缓存）', value: 302 },
  { label: '307 临时跳转（保留 HTTP 方法）', value: 307 },
  { label: '301 永久跳转（浏览器长期强缓存）', value: 301 },
  { label: '308 永久跳转', value: 308 },
]

/**
 * Open the dialog to add a new managed shortlink domain. Use when the user wants to register a new domain.
 * @tool readonly
 */
function openCreateModal() {
  editingDomain.value = null
  clearExistingHook.value = false
  Object.assign(formState, {
    domain: '',
    displayName: '',
    workerName: '',
    deployHookUrl: '',
    webAnalyticsToken: '',
    analytics: createDefaultDomainAnalytics(),
    defaultRedirectStatus: systemDefaults.value.defaultRedirectStatus,
    homeMode: 'landing',
    homeRedirectUrl: '',
    homeCardSlug: '',
    cacheMaxAgeSeconds: systemDefaults.value.defaultCacheMaxAgeSeconds,
  })
  modalOpen.value = true
}

function openEditModal(item: EnrichedDomainItem) {
  editingDomain.value = item.domain
  clearExistingHook.value = false
  const resolvedAnalytics = resolveDomainAnalytics(item.analytics, item.webAnalyticsToken)
  Object.assign(formState, {
    domain: item.domain,
    displayName: item.displayName,
    workerName: item.workerName || '',
    deployHookUrl: '',
    webAnalyticsToken: resolvedAnalytics.cloudflare.token,
    analytics: resolvedAnalytics,
    defaultRedirectStatus: item.defaultRedirectStatus,
    homeMode: item.homeMode,
    homeRedirectUrl: item.homeRedirectUrl || '',
    homeCardSlug: item.homeCardSlug || '',
    cacheMaxAgeSeconds: item.cacheMaxAgeSeconds,
  })
  modalOpen.value = true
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
    toast.add({
      title: editingDomain.value ? '域名配置已更新' : '已添加新域名',
      description: res.domain.domain,
      color: 'success',
      icon: 'i-lucide-check-circle',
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

/**
 * Remove a managed domain from the console list. Use when the user asks to unregister a specific domain.
 * @tool confirm
 */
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

/**
 * Trigger a Cloudflare build and deploy for a specific domain. Use when the user wants to publish a domain's changes live.
 * @tool confirm
 */
async function handleTriggerPublish(domain: string) {
  selectDomain(domain)
  await publishActiveDomain()
}
</script>

<template>
  <UDashboardPanel id="admin-domains">
    <template #header>
      <UDashboardNavbar title="多域名与 Deploy Hook">
        <template #leading>
          <UDashboardSidebarCollapse />
        </template>
        <template #right>
          <UButton
            label="添加域名"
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
          color="info"
          variant="subtle"
          icon="i-lucide-lock"
          title="单入口多域名安全隔离"
          description="Deploy Hook URL 仅保存在私有 D1 数据库中，前端接口只返回脱敏状态，不会向浏览器明文下发。每个域名对应独立的 Cloudflare Worker 项目（通过 SITE_DOMAIN 环境变量区分构建产物）。"
        />

        <div
          v-if="domains.length === 0"
          class="rounded-2xl border border-dashed border-default bg-elevated/60 p-10 text-center"
        >
          <p class="text-sm text-muted">
            尚未登记任何域名，点击右上角「添加域名」开始配置。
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
                      label="当前选中"
                    />
                    <UBadge
                      v-if="item.hasUnpublishedChanges"
                      color="warning"
                      variant="subtle"
                      size="xs"
                      label="待发布"
                    />
                  </div>
                  <p class="mt-0.5 text-xs text-muted">
                    {{ item.displayName }}
                    <span v-if="item.workerName"> · Worker: {{ item.workerName }}</span>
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
                <span class="text-muted">Deploy Hook：</span>
                <span
                  v-if="item.hasDeployHook"
                  class="font-mono text-success"
                >
                  已配置 ({{ item.deployHookPreview }})
                </span>
                <span v-else class="text-warning">未配置</span>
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
                label="触发发布"
                icon="i-lucide-rocket"
                color="primary"
                variant="soft"
                size="xs"
                :loading="publishing && activeDomain === item.domain"
                :disabled="!item.hasDeployHook"
                @click="handleTriggerPublish(item.domain)"
              />
            </div>
          </div>
        </div>
      </div>

      <UModal
        v-model:open="modalOpen"
        :title="editingDomain ? `编辑域名：${editingDomain}` : '添加管理域名'"
        description="配置该域名对应的 Cloudflare Workers Builds Deploy Hook、多平台统计接入与首页策略。"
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
                  placeholder="go.example.com"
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
                label="Worker 项目名称"
                hint="免填 WORKER_NAME 环境变量"
                description="填写后公开域名构建（pnpm run build:site）会自动以此作为 wrangler deploy 名称。"
              >
                <UInput
                  v-model="formState.workerName"
                  placeholder="redirector-go"
                  class="w-full font-mono"
                />
              </UFormField>

              <UFormField name="cacheMaxAgeSeconds" label="静态卡片缓存 (秒)" hint="默认继承系统设置">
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
              name="deployHookUrl"
              label="Workers Builds Deploy Hook URL"
              :description="editingDomain ? '出于安全考虑不回显已有密钥，留空表示保留原 Hook；填写新 URL 将覆盖。' : '在 Cloudflare Dashboard -> Workers -> Settings -> Builds -> Deploy Hooks 创建。'"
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
                  <div class="flex items-center gap-1.5">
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
              required
            >
              <UInput
                v-model="formState.homeCardSlug"
                placeholder="links"
                class="w-full font-mono"
              />
            </UFormField>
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
