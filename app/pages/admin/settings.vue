<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import * as z from 'zod'
import type { RedirectStatus } from '~~/shared/schemas/common'
import type { DomainAnalytics } from '~~/shared/schemas/domain'
import {
  systemSettingsInputSchema,
  type PublicSystemSettings,
} from '~~/shared/schemas/settings'
import {
  createDefaultDomainAnalytics,
  listEnabledAnalyticsProviders,
  resolveDomainAnalytics,
  sendPostHogTestEvent,
  type AnalyticsProviderId,
} from '~~/shared/utils/analytics'
import { extractErrorMessage } from '~/composables/useAdminState'

definePageMeta({ layout: 'admin' })
const { t } = useAdminI18n()
useHead({ title: computed(() => `${t('settings.title')} · Redirector`) })

const toast = useToast()
const {
  domains,
  unpublishedDomains,
  activeDomain,
  hasDirectDeploy,
  canPublishDomain,
  refreshAuthSession,
  refreshDomains,
  publishAllUnpublishedDomains,
} = useAdminState()

interface EffectiveAuthInfo {
  configured: boolean
  source: 'env' | 'd1' | 'unconfigured'
  teamDomain: string
  audCount: number
  needsAccessSetup: boolean
  detectedFromSession: {
    teamDomain: string
    aud: string
  } | null
}

interface SettingsResponse {
  settings: PublicSystemSettings
  effectiveAuth: EffectiveAuthInfo
}

const loading = ref(false)
const saving = ref(false)
const testingPosthog = ref(false)
const updatedAt = ref<string | null>(null)
const updatedBy = ref<string | null>(null)
const effectiveAuth = ref<EffectiveAuthInfo | null>(null)
const selectedBuildDomain = ref('')
const hasCfDeployApiToken = ref(false)
const cfDeployApiTokenPreview = ref<string | undefined>(undefined)
const clearExistingDeployToken = ref(false)
const hasMcpToken = ref(false)
const mcpTokenPreview = ref<string | undefined>(undefined)
const cfAccounts = ref<Array<{ id: string, name: string }>>([])
const loadingCfAccounts = ref(false)

const formSchema = systemSettingsInputSchema
type FormSchema = z.output<typeof formSchema>

const formState = reactive<{
  cfAccessTeamDomain: string
  cfAccessAud: string
  defaultRedirectStatus: RedirectStatus
  defaultCacheMaxAgeSeconds: number
  defaultAnalytics: DomainAnalytics
  cfAccountId: string
  cfD1DatabaseId: string
  d1DatabaseName: string
  cfDeployApiToken: string
  mcpEnabled: boolean
}>({
  cfAccessTeamDomain: '',
  cfAccessAud: '',
  defaultRedirectStatus: 302,
  defaultCacheMaxAgeSeconds: 60,
  defaultAnalytics: createDefaultDomainAnalytics(),
  cfAccountId: '',
  cfD1DatabaseId: '',
  d1DatabaseName: 'redirector-db',
  cfDeployApiToken: '',
  mcpEnabled: true,
})

const POSTHOG_CLOUD_PRESETS = [
  { label: 'US Cloud', host: 'https://us.i.posthog.com' },
  { label: 'EU Cloud', host: 'https://eu.i.posthog.com' },
] as const

const statusItems = [
  { label: '302 临时跳转（推荐）', value: 302 },
  { label: '301 永久跳转（浏览器强缓存）', value: 301 },
  { label: '307 临时跳转（保留 HTTP 方法）', value: 307 },
  { label: '308 永久跳转（保留 HTTP 方法）', value: 308 },
]

const enabledDefaultProviders = computed(() => {
  return listEnabledAnalyticsProviders(formState.defaultAnalytics)
})

const buildDomainOptions = computed(() => {
  return domains.value.map(d => ({
    label: d.workerName ? `${d.domain} (${d.workerName})` : d.domain,
    value: d.domain,
  }))
})

watch(
  [domains, activeDomain],
  () => {
    if (!selectedBuildDomain.value) {
      selectedBuildDomain.value = activeDomain.value || domains.value[0]?.domain || 'go.example.com'
    }
  },
  { immediate: true },
)

const selectedBuildDomainRecord = computed(() => {
  return domains.value.find(d => d.domain === selectedBuildDomain.value) ?? null
})

const minimalBuildVarsText = computed(() => {
  const targetDomain = selectedBuildDomain.value || 'go.example.com'
  const lines = [
    `SITE_DOMAIN=${targetDomain}`,
    'CF_API_TOKEN=<你的 Cloudflare API Token（D1 Read；带 Account/D1 List 权限可免填下方 ID）>',
  ]
  if (formState.cfAccountId.trim()) {
    lines.push(`# 可选（多账号或最小权限 Token 时补充）: CF_ACCOUNT_ID=${formState.cfAccountId.trim()}`)
  }
  if (formState.cfD1DatabaseId.trim()) {
    lines.push(`# 可选（未写入 wrangler.jsonc 时补充）: CF_D1_DATABASE_ID=${formState.cfD1DatabaseId.trim()}`)
  }
  if (formState.d1DatabaseName.trim() && formState.d1DatabaseName.trim() !== 'redirector-db') {
    lines.push(`# 可选（非默认库名时补充）: CF_D1_DATABASE_NAME=${formState.d1DatabaseName.trim()}`)
  }
  return lines.join('\n')
})

function buildCfApiTokenTemplateUrl(
  permissions: Array<{ key: string, type: 'read' | 'edit' }>,
  name: string,
  includeZoneScope = true,
): string {
  const accountId = formState.cfAccountId.trim() || '*'
  const params = new URLSearchParams({
    permissionGroupKeys: JSON.stringify(permissions),
    accountId,
    ...(includeZoneScope ? { zoneId: 'all' } : {}),
    name,
  })
  return `https://dash.cloudflare.com/profile/api-tokens?${params.toString()}`
}

const directDeployFullTokenUrl = computed(() =>
  buildCfApiTokenTemplateUrl(
    [
      { key: 'workers_scripts', type: 'edit' },
      { key: 'account_settings', type: 'read' },
      { key: 'zone', type: 'read' },
      { key: 'workers_routes', type: 'edit' },
    ],
    'Redirector Direct Deploy',
    true,
  ),
)

const directDeployMinimalTokenUrl = computed(() =>
  buildCfApiTokenTemplateUrl(
    [
      { key: 'workers_scripts', type: 'edit' },
      { key: 'account_settings', type: 'read' },
    ],
    'Redirector Assets Only',
    false,
  ),
)

const d1BuildReadTokenUrl = computed(() =>
  buildCfApiTokenTemplateUrl(
    [
      { key: 'd1', type: 'read' },
      { key: 'account_settings', type: 'read' },
    ],
    'Redirector Build D1 Read',
    false,
  ),
)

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

function setPosthogHost(host: string) {
  formState.defaultAnalytics.posthog.apiHost = host
}

async function testPosthogConnection() {
  testingPosthog.value = true
  try {
    const res = await sendPostHogTestEvent(
      formState.defaultAnalytics.posthog.apiKey,
      formState.defaultAnalytics.posthog.apiHost,
      activeDomain.value || undefined,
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

function applyDetectedZeroTrust() {
  const detected = effectiveAuth.value?.detectedFromSession
  if (!detected) return
  formState.cfAccessTeamDomain = detected.teamDomain
  formState.cfAccessAud = detected.aud
  toast.add({
    title: '已填入当前 Zero Trust 会话参数',
    description: '请点击「保存系统设置」写入 D1 并锁定鉴权。',
    color: 'info',
  })
}

async function copyText(text: string, label: string) {
  if (!import.meta.client) return
  await navigator.clipboard.writeText(text)
  toast.add({ title: `已复制 ${label}`, color: 'success', duration: 2000 })
}

function formatTime(iso?: string | null): string {
  if (!iso) return '尚未保存（使用内置默认值）'
  return new Date(iso).toLocaleString('zh-CN', { hour12: false })
}

async function loadCfAccounts() {
  if (!hasCfDeployApiToken.value) return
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
  { label: '不设默认（发布时按域名所属 Zone 自动识别账号）', value: '__auto__' },
  ...cfAccounts.value.map(a => ({
    label: `${a.name} (${a.id.slice(0, 8)}...)`,
    value: a.id,
  })),
])

const selectedGlobalCfAccount = computed({
  get: () => formState.cfAccountId.trim() || '__auto__',
  set: (val: string) => {
    formState.cfAccountId = val === '__auto__' ? '' : val
  },
})

function applySettingsResponse(res: SettingsResponse) {
  const s = res.settings
  Object.assign(formState, {
    cfAccessTeamDomain: s.cfAccessTeamDomain || '',
    cfAccessAud: s.cfAccessAud || '',
    defaultRedirectStatus: s.defaultRedirectStatus,
    defaultCacheMaxAgeSeconds: s.defaultCacheMaxAgeSeconds,
    defaultAnalytics: resolveDomainAnalytics(s.defaultAnalytics),
    cfAccountId: s.cfAccountId || '',
    cfD1DatabaseId: s.cfD1DatabaseId || '',
    d1DatabaseName: s.d1DatabaseName || 'redirector-db',
    cfDeployApiToken: '',
    mcpEnabled: s.mcpEnabled !== false,
  })
  hasCfDeployApiToken.value = Boolean(s.hasCfDeployApiToken)
  cfDeployApiTokenPreview.value = s.cfDeployApiTokenPreview
  clearExistingDeployToken.value = false
  hasMcpToken.value = Boolean(s.hasMcpToken)
  mcpTokenPreview.value = s.mcpTokenPreview
  updatedAt.value = s.updatedAt
  updatedBy.value = s.updatedBy
  effectiveAuth.value = res.effectiveAuth
  if (hasCfDeployApiToken.value && cfAccounts.value.length === 0) {
    loadCfAccounts()
  }
}

async function loadSettings() {
  loading.value = true
  try {
    const res = await $fetch<SettingsResponse>('/api/settings')
    applySettingsResponse(res)
  }
  catch (err) {
    toast.add({
      title: '加载系统设置失败',
      description: extractErrorMessage(err),
      color: 'error',
    })
  }
  finally {
    loading.value = false
  }
}

async function onSubmit(event: FormSubmitEvent<FormSchema>) {
  saving.value = true
  try {
    const payload = {
      ...event.data,
      cfDeployApiToken: clearExistingDeployToken.value
        ? ''
        : (formState.cfDeployApiToken.trim() ? formState.cfDeployApiToken.trim() : undefined),
    }
    const res = await $fetch<SettingsResponse & { ok: boolean }>('/api/settings', {
      method: 'PUT',
      body: payload,
    })
    applySettingsResponse(res)
    await Promise.all([refreshAuthSession(), refreshDomains()])
    const publishablePending = unpublishedDomains.value.filter(d => canPublishDomain(d))
    toast.add({
      title: publishablePending.length > 0
        ? `系统设置已保存（${publishablePending.length} 个域名待部署）`
        : '系统设置已保存到 D1',
      description: publishablePending.length > 0
        ? '全局统计或默认策略变更需推送部署到对应域名后才会在线上生效。'
        : (res.effectiveAuth.source === 'env'
            ? '已保存（当前 Zero Trust 由环境变量优先覆盖）。'
            : '后台配置已实时生效。'),
      color: 'success',
      icon: 'i-lucide-check-circle',
      duration: publishablePending.length > 0 ? 7000 : 4000,
      actions: publishablePending.length > 0
        ? [{
            label: publishablePending.length > 1
              ? `一键部署全部 (${publishablePending.length})`
              : (hasDirectDeploy.value ? `立即一键部署 ${publishablePending[0]!.domain}` : '立即触发发布'),
            icon: 'i-lucide-rocket',
            color: 'primary',
            variant: 'solid',
            onClick: () => {
              void publishAllUnpublishedDomains()
            },
          }]
        : undefined,
    })
  }
  catch (err) {
    toast.add({
      title: '保存系统设置失败',
      description: extractErrorMessage(err),
      color: 'error',
    })
  }
  finally {
    saving.value = false
  }
}

onMounted(() => {
  loadSettings()
})
</script>

<template>
  <UDashboardPanel id="admin-settings">
    <template #header>
      <UDashboardNavbar :title="t('settings.title')">
        <template #leading>
          <UDashboardSidebarCollapse />
        </template>
        <template #right>
          <div class="flex items-center gap-2">
            <UButton
              icon="i-lucide-refresh-cw"
              color="neutral"
              variant="ghost"
              size="sm"
              :loading="loading"
              @click="loadSettings"
            />
            <UButton
              type="submit"
              form="system-settings-form"
              :label="t('settings.saveAll')"
              icon="i-lucide-save"
              color="primary"
              size="sm"
              :loading="saving"
            />
          </div>
        </template>
      </UDashboardNavbar>
    </template>

    <template #body>
      <div class="mx-auto max-w-5xl space-y-6 p-6">
        <UAlert
          color="primary"
          variant="subtle"
          icon="i-lucide-sliders-horizontal"
          title="后台集中配置 · 极简零环境变量部署"
          description="管理后台 Worker 无需必填任何环境变量：配置好下方 Cloudflare API Token 后，新增任意域名（如 btw.cx）即可在后台 2 秒一键直推纯静态 0 额度 Worker 并自动绑定域名，无需再手动建 Git 项目或配 Deploy Hook。"
        />

        <UForm
          id="system-settings-form"
          :schema="formSchema"
          :state="formState"
          class="space-y-6"
          @submit="onSubmit"
        >
          <!-- 0. Cloudflare 1-Click Direct Upload Deploy -->
          <section class="space-y-4 rounded-2xl border border-default bg-elevated p-5">
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 class="flex items-center gap-2 text-base font-semibold text-highlighted">
                  <UIcon name="i-lucide-rocket" class="size-4.5 text-primary" />
                  Cloudflare 一键直推部署（Direct Upload · 推荐）
                </h2>
                <p class="mt-1 text-xs text-muted">
                  填写 API Token 后，任意托管域名点击「一键部署」直接通过 Cloudflare Workers Static Assets API 推送纯静态资产（无 JS 脚本，0 公开 Worker 额度，~2 秒生效），并自动绑定自定义域名。
                </p>
              </div>
              <UBadge
                :color="hasCfDeployApiToken ? 'success' : 'warning'"
                variant="subtle"
                size="sm"
                :label="hasCfDeployApiToken ? `已就绪 (${cfDeployApiTokenPreview || '已配置'})` : '未配置（需填 Hook 或配此 Token）'"
              />
            </div>

            <div class="grid gap-4 sm:grid-cols-2">
              <UFormField
                name="cfDeployApiToken"
                label="Cloudflare API Token"
                hint="仅存 D1 · 不回显明文"
                :description="hasCfDeployApiToken ? '留空表示保留当前已存 Token；输入新 Token 将覆盖。' : '在 Cloudflare Dashboard → My Profile → API Tokens → Create Custom Token 创建。'"
              >
                <UInput
                  v-model="formState.cfDeployApiToken"
                  type="password"
                  placeholder="粘贴 Cloudflare Custom API Token"
                  :disabled="clearExistingDeployToken"
                  class="w-full font-mono"
                />
              </UFormField>

              <UFormField
                name="cfAccountId"
                label="默认 Cloudflare Account ID（多账号兜底）"
                hint="可选 · 域名优先按 Zone 自动匹配"
                description="多账号场景下，部署时会自动按每个域名所属 Zone 定位对应账号；也可在此下拉选择兜底默认账号，或在单域名编辑页单独覆盖。"
              >
                <div class="space-y-2">
                  <div v-if="hasCfDeployApiToken" class="flex items-center gap-2">
                    <USelect
                      v-model="selectedGlobalCfAccount"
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
                    placeholder="留空则按域名 Zone 自动识别对应账号"
                    class="w-full font-mono"
                  />
                </div>
              </UFormField>
            </div>

            <UCheckbox
              v-if="hasCfDeployApiToken && cfDeployApiTokenPreview !== 'env:CF_DEPLOY_API_TOKEN'"
              v-model="clearExistingDeployToken"
              label="清除当前已保存的 Cloudflare API Token"
            />

            <div class="rounded-xl border border-muted bg-default/70 p-3.5 text-xs text-muted space-y-2.5">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <p class="font-medium text-highlighted">
                  推荐的最小 API Token 权限清单（已预填模板，打开后直接点「Continue → Create Token」）：
                </p>
                <div class="flex flex-wrap items-center gap-1.5">
                  <UButton
                    :to="directDeployFullTokenUrl"
                    target="_blank"
                    external
                    label="一键创建推荐令牌（含自动绑域名）"
                    icon="i-lucide-external-link"
                    color="primary"
                    variant="soft"
                    size="xs"
                  />
                  <UButton
                    :to="directDeployMinimalTokenUrl"
                    target="_blank"
                    external
                    label="仅创建最小推送令牌"
                    icon="i-lucide-key-round"
                    color="neutral"
                    variant="outline"
                    size="xs"
                  />
                </div>
              </div>
              <ul class="list-disc space-y-1 pl-4">
                <li><code class="font-mono text-default">Account → Workers Scripts → Edit</code>（<strong>必填</strong>：直推静态资产与创建纯静态 Worker）</li>
                <li><code class="font-mono text-default">Account → Account Settings → Read</code>（可选：留空 Account ID 时自动发现账号）</li>
                <li><code class="font-mono text-default">Zone → Zone → Read</code> + <code class="font-mono text-default">Zone → Workers Routes → Edit</code>（可选：自动绑定 <code class="font-mono">btw.cx</code> 等自定义域名）</li>
              </ul>
            </div>

            <div class="flex flex-wrap items-center justify-between gap-3 border-t border-muted pt-3.5">
              <div class="space-y-0.5">
                <p class="text-xs font-medium text-highlighted">
                  远程 MCP 服务（<code class="font-mono">/api/mcp</code> · Streamable HTTP）
                </p>
                <p class="text-[11px] text-muted">
                  开启后可用 Cursor / Claude Code / Antigravity 直连本后台管理短链、生成卡片并触发一键部署。Token 请点击左下角「远程 MCP」生成（当前：{{ hasMcpToken ? mcpTokenPreview : '未生成' }}）。
                </p>
              </div>
              <USwitch v-model="formState.mcpEnabled" label="启用 /api/mcp" />
            </div>
          </section>

          <!-- 1. Zero Trust Access Settings -->
          <section class="space-y-4 rounded-2xl border border-default bg-elevated p-5">
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 class="flex items-center gap-2 text-base font-semibold text-highlighted">
                  <UIcon name="i-lucide-shield-check" class="size-4.5 text-primary" />
                  Cloudflare Zero Trust Access 鉴权
                </h2>
                <p class="mt-1 text-xs text-muted">
                  直接在此配置并锁定 Team Domain 与 Application AUD Tag，无需设置 <code class="font-mono">CF_ACCESS_TEAM_DOMAIN</code> / <code class="font-mono">CF_ACCESS_AUD</code> 环境变量。环境变量仅作紧急覆盖兜底。
                </p>
              </div>
              <UBadge
                v-if="effectiveAuth"
                :color="effectiveAuth.source === 'd1' ? 'success' : effectiveAuth.source === 'env' ? 'info' : 'warning'"
                variant="subtle"
                size="sm"
                :label="effectiveAuth.source === 'd1' ? '后台 D1 已锁定' : effectiveAuth.source === 'env' ? '环境变量优先覆盖中' : '首次待绑定'"
              />
            </div>

            <UAlert
              v-if="effectiveAuth?.detectedFromSession && effectiveAuth.source === 'unconfigured'"
              color="warning"
              variant="subtle"
              icon="i-lucide-sparkles"
              title="已自动识别到当前 Cloudflare Zero Trust Access 会话"
              :description="`检测到 Team Domain: ${effectiveAuth.detectedFromSession.teamDomain}，AUD: ${effectiveAuth.detectedFromSession.aud}。点击下方按钮填入并保存即可永久锁定，防止其他团队令牌访问。`"
            >
              <template #actions>
                <UButton
                  type="button"
                  label="一键填入当前会话"
                  icon="i-lucide-wand-2"
                  color="warning"
                  size="xs"
                  @click="applyDetectedZeroTrust"
                />
              </template>
            </UAlert>

            <UAlert
              v-else-if="effectiveAuth?.source === 'env'"
              color="info"
              variant="subtle"
              icon="i-lucide-info"
              title="当前由 Worker 环境变量接管 Zero Trust 配置"
              :description="`当前生效：${effectiveAuth.teamDomain}（${effectiveAuth.audCount} 个 AUD）。若希望改由本页后台管理，请删除 Worker 运行时中的 CF_ACCESS_TEAM_DOMAIN 与 CF_ACCESS_AUD 环境变量。`"
            />

            <div class="grid gap-4 sm:grid-cols-2">
              <UFormField
                name="cfAccessTeamDomain"
                label="Zero Trust Team Domain"
                hint="后台管理 · 免环境变量"
                description="例如 my-team.cloudflareaccess.com（自动去除 https:// 前缀）"
              >
                <UInput
                  v-model="formState.cfAccessTeamDomain"
                  placeholder="my-team.cloudflareaccess.com"
                  class="w-full font-mono"
                />
              </UFormField>

              <UFormField
                name="cfAccessAud"
                label="Application Audience (AUD) Tag"
                hint="支持逗号分隔多个"
                description="在 Cloudflare Zero Trust → Access → Applications 对应应用中复制。"
              >
                <UInput
                  v-model="formState.cfAccessAud"
                  placeholder="a1b2c3d4e5f6..."
                  class="w-full font-mono"
                />
              </UFormField>
            </div>
          </section>

          <!-- 2. Global Default Policies & Multi-Provider Analytics -->
          <section class="space-y-4 rounded-2xl border border-default bg-elevated p-5">
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 class="flex items-center gap-2 text-base font-semibold text-highlighted">
                  <UIcon name="i-lucide-bar-chart-3" class="size-4.5 text-primary" />
                  全局默认策略与多平台统计（0 Worker 额度）
                </h2>
                <p class="mt-1 text-xs text-muted">
                  在此配置一次后，所有域名自动继承以下默认状态码、缓存时长与统计平台；单域名在「域名与 Hook」中单独填写某项时仅覆盖该项。
                </p>
              </div>
              <div class="flex flex-wrap items-center gap-1.5">
                <UBadge
                  v-for="provider in enabledDefaultProviders"
                  :key="provider.id"
                  :color="analyticsBadgeColor(provider.id)"
                  variant="soft"
                  size="xs"
                  :label="provider.label"
                />
                <UBadge
                  v-if="enabledDefaultProviders.length === 0"
                  color="neutral"
                  variant="subtle"
                  size="xs"
                  label="全局统计未配置"
                />
              </div>
            </div>

            <div class="grid gap-4 sm:grid-cols-2">
              <UFormField
                name="defaultRedirectStatus"
                label="全局默认跳转状态码"
                description="新建域名默认沿用此状态码（支持 301 / 302 / 307 / 308）。"
              >
                <USelect
                  v-model="formState.defaultRedirectStatus"
                  :items="statusItems"
                  value-key="value"
                  label-key="label"
                  class="w-full"
                />
              </UFormField>

              <UFormField
                name="defaultCacheMaxAgeSeconds"
                label="全局默认静态缓存 (秒)"
                description="聚合卡片页与统计页默认 Cache-Control max-age。"
              >
                <UInput
                  v-model.number="formState.defaultCacheMaxAgeSeconds"
                  type="number"
                  :min="0"
                  :max="86400"
                  class="w-full font-mono"
                />
              </UFormField>
            </div>

            <div class="grid gap-3 md:grid-cols-2">
              <!-- Cloudflare Web Analytics -->
              <div class="rounded-xl border border-muted bg-default p-3.5">
                <UFormField
                  name="defaultAnalytics.cloudflare.token"
                  label="Cloudflare Web Analytics Token"
                  hint="原生 Beacon"
                >
                  <UInput
                    v-model="formState.defaultAnalytics.cloudflare.token"
                    placeholder="32 位十六进制 token"
                    class="w-full font-mono"
                  />
                </UFormField>
              </div>

              <!-- GA4 -->
              <div class="rounded-xl border border-muted bg-default p-3.5">
                <UFormField
                  name="defaultAnalytics.ga4.measurementId"
                  label="Google Analytics 4 (GA4)"
                  hint="G-XXXXXXXXXX"
                >
                  <UInput
                    v-model="formState.defaultAnalytics.ga4.measurementId"
                    placeholder="G-XXXXXXXXXX"
                    class="w-full font-mono"
                  />
                </UFormField>
              </div>

              <!-- PostHog -->
              <div class="space-y-2.5 rounded-xl border border-muted bg-default p-3.5 md:col-span-2">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <span class="text-xs font-medium text-highlighted">PostHog（零 SDK 直连 /i/v0/e/ 匿名 Beacon）</span>
                  <div class="flex flex-wrap items-center gap-1.5">
                    <UButton
                      v-for="preset in POSTHOG_CLOUD_PRESETS"
                      :key="preset.host"
                      type="button"
                      size="xs"
                      :label="preset.label"
                      :color="formState.defaultAnalytics.posthog.apiHost.trim().replace(/\/+$/, '') === preset.host ? 'primary' : 'neutral'"
                      :variant="formState.defaultAnalytics.posthog.apiHost.trim().replace(/\/+$/, '') === preset.host ? 'soft' : 'outline'"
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
                      :disabled="!formState.defaultAnalytics.posthog.apiKey.trim()"
                      @click="testPosthogConnection"
                    />
                  </div>
                </div>
                <div class="grid gap-3 sm:grid-cols-2">
                  <UFormField name="defaultAnalytics.posthog.apiKey" label="Project API Key">
                    <UInput
                      v-model="formState.defaultAnalytics.posthog.apiKey"
                      placeholder="phc_xxxxxxxxxxxxxxxx"
                      class="w-full font-mono"
                    />
                  </UFormField>
                  <UFormField name="defaultAnalytics.posthog.apiHost" label="API Host">
                    <UInput
                      v-model="formState.defaultAnalytics.posthog.apiHost"
                      placeholder="https://us.i.posthog.com"
                      class="w-full font-mono"
                    />
                  </UFormField>
                </div>
                <p class="text-[11px] leading-relaxed text-muted">
                  已内置标准 UUIDv7 <code class="font-mono">$session_id</code> / <code class="font-mono">$pageleave</code> 与设备来源属性，完整兼容 PostHog Web Analytics。请确保 US / EU 区域与控制台一致；广告拦截器可能拦截 <code class="font-mono">posthog.com</code>（可填自建反代地址）；保存后需重新点击对应域名的「一键部署」生效。
                </p>
              </div>

              <!-- Umami -->
              <div class="space-y-2.5 rounded-xl border border-muted bg-default p-3.5">
                <UFormField name="defaultAnalytics.umami.websiteId" label="Umami Website ID">
                  <UInput
                    v-model="formState.defaultAnalytics.umami.websiteId"
                    placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                    class="w-full font-mono"
                  />
                </UFormField>
                <UFormField name="defaultAnalytics.umami.scriptUrl" label="Umami Script URL">
                  <UInput
                    v-model="formState.defaultAnalytics.umami.scriptUrl"
                    placeholder="https://cloud.umami.is/script.js"
                    class="w-full font-mono"
                  />
                </UFormField>
              </div>

              <!-- Plausible -->
              <div class="space-y-2.5 rounded-xl border border-muted bg-default p-3.5">
                <UFormField name="defaultAnalytics.plausible.domain" label="Plausible Domain">
                  <UInput
                    v-model="formState.defaultAnalytics.plausible.domain"
                    placeholder="go.example.com"
                    class="w-full font-mono"
                  />
                </UFormField>
                <UFormField name="defaultAnalytics.plausible.scriptUrl" label="Plausible Script URL">
                  <UInput
                    v-model="formState.defaultAnalytics.plausible.scriptUrl"
                    placeholder="https://plausible.io/js/script.js"
                    class="w-full font-mono"
                  />
                </UFormField>
              </div>

              <!-- Custom Beacon -->
              <div class="rounded-xl border border-muted bg-default p-3.5 md:col-span-2">
                <UFormField
                  name="defaultAnalytics.customBeacon.endpointUrl"
                  label="自定义 Beacon Webhook URL"
                  hint="sendBeacon JSON POST"
                  description="兼容 Matomo / Rybbit / Tinybird 或自建采集端点，0 Worker 额度消耗。"
                >
                  <UInput
                    v-model="formState.defaultAnalytics.customBeacon.endpointUrl"
                    placeholder="https://analytics.example.com/collect"
                    class="w-full font-mono"
                  />
                </UFormField>
              </div>
            </div>
          </section>

          <!-- 3. Minimal Build Env Generator for Public Static Workers -->
          <section class="space-y-4 rounded-2xl border border-default bg-elevated p-5">
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 class="flex items-center gap-2 text-base font-semibold text-highlighted">
                  <UIcon name="i-lucide-terminal" class="size-4.5 text-primary" />
                  公开域名极简构建配置（可选 · Git Builds 回退模式）
                </h2>
                <p class="mt-1 text-xs text-muted">
                  公开域名构建时自动从后台读取 Worker 名称与统计配置，并可从 <code class="font-mono">wrangler.jsonc</code> 与 API Token 自动发现 Account ID / D1 数据库 ID。以下非敏感 ID 仅作备注与命令生成辅助，全部可选。
                </p>
              </div>
              <UButton
                :to="d1BuildReadTokenUrl"
                target="_blank"
                external
                label="一键创建 D1 只读令牌"
                icon="i-lucide-external-link"
                color="neutral"
                variant="outline"
                size="xs"
              />
            </div>

            <div class="grid gap-4 sm:grid-cols-3">
              <UFormField name="cfAccountId" label="CF Account ID" hint="可选备注">
                <UInput
                  v-model="formState.cfAccountId"
                  placeholder="留空则构建自动发现"
                  class="w-full font-mono"
                />
              </UFormField>

              <UFormField name="cfD1DatabaseId" label="D1 Database ID" hint="可选备注">
                <UInput
                  v-model="formState.cfD1DatabaseId"
                  placeholder="留空则读取 wrangler.jsonc / 自动发现"
                  class="w-full font-mono"
                />
              </UFormField>

              <UFormField name="d1DatabaseName" label="D1 数据库名称" hint="默认 redirector-db">
                <UInput
                  v-model="formState.d1DatabaseName"
                  placeholder="redirector-db"
                  class="w-full font-mono"
                />
              </UFormField>
            </div>

            <div class="space-y-3 rounded-xl border border-muted bg-default p-4">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex items-center gap-2">
                  <span class="text-xs font-medium text-highlighted">选择公开域名生成构建配置：</span>
                  <USelect
                    v-if="buildDomainOptions.length > 0"
                    v-model="selectedBuildDomain"
                    :items="buildDomainOptions"
                    value-key="value"
                    label-key="label"
                    size="xs"
                    class="w-56 font-mono"
                  />
                </div>
                <UButton
                  type="button"
                  label="复制环境变量"
                  icon="i-lucide-copy"
                  color="neutral"
                  variant="ghost"
                  size="xs"
                  @click="copyText(minimalBuildVarsText, '公开域名构建环境变量')"
                />
              </div>

              <div class="grid gap-2 text-xs sm:grid-cols-2">
                <div class="rounded-lg border border-muted bg-elevated px-3 py-2">
                  <span class="text-muted">Build command：</span>
                  <code class="font-mono font-semibold text-highlighted">pnpm run build:site</code>
                </div>
                <div class="rounded-lg border border-muted bg-elevated px-3 py-2">
                  <span class="text-muted">Deploy command：</span>
                  <code class="font-mono font-semibold text-highlighted">npx wrangler deploy</code>
                </div>
              </div>

              <pre class="overflow-x-auto rounded-lg border border-muted bg-elevated p-3 font-mono text-xs leading-relaxed text-default">{{ minimalBuildVarsText }}</pre>

              <p class="text-[11px] text-muted">
                Worker 名称自动读取你在「域名与 Hook」中为
                <code class="font-mono text-highlighted">{{ selectedBuildDomain }}</code>
                填写的 Worker 项目名称（当前：
                <code class="font-mono text-highlighted">{{ selectedBuildDomainRecord?.workerName || '未填则沿用 wrangler.jsonc' }}</code>
                ），无需再配 <code class="font-mono">WORKER_NAME</code> 或 <code class="font-mono">ENABLE_ADMIN</code>。
              </p>
            </div>
          </section>

          <div class="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p class="text-xs text-muted">
              最近保存：{{ formatTime(updatedAt) }}
              <span v-if="updatedBy"> · 操作人：{{ updatedBy }}</span>
            </p>
            <UButton
              type="submit"
              label="保存系统设置"
              icon="i-lucide-save"
              color="primary"
              :loading="saving"
            />
          </div>
        </UForm>
      </div>
    </template>
  </UDashboardPanel>
</template>
