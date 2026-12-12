<script setup lang="ts">
import type { DomainMeta } from '~~/shared/schemas/domain'
import type {
  CloudflareTrackingRewriteConfig,
  GenerateHeadersResult,
  GenerateRedirectsResult,
} from '~~/shared/utils/cloudflare-artifacts'
import {
  CF_MAX_DYNAMIC_REDIRECTS,
  CF_MAX_STATIC_REDIRECTS,
} from '~~/shared/schemas/common'
import {
  hasAnyAnalyticsProvider,
  listEnabledAnalyticsProviders,
  type AnalyticsProviderId,
} from '~~/shared/utils/analytics'
import { extractErrorMessage } from '~/composables/useAdminState'

definePageMeta({ layout: 'admin' })
useHead({ title: '概览与发布 · Redirector' })

const toast = useToast()
const {
  activeDomain,
  activeDomainItem,
  siteDomain,
  publishing,
  refreshDomains,
  publishActiveDomain,
  selectDomain,
} = useAdminState()

interface ArtifactsResponse {
  domain: string
  meta: DomainMeta
  hasUnpublishedChanges: boolean
  redirects: GenerateRedirectsResult
  headers: GenerateHeadersResult
  effectiveAnalytics?: import('~~/shared/schemas/domain').DomainAnalytics
  prerenderedCards: string[]
  trackingRewriteRules: CloudflareTrackingRewriteConfig
}

const loadingArtifacts = ref(false)
const seeding = ref(false)
const artifacts = ref<ArtifactsResponse | null>(null)
const activeArtifactTab = ref('redirects')

/**
 * Refresh the generated redirect rules and cache headers preview for the active domain. Use when the user wants the latest build preview.
 * @tool readonly
 */
async function loadArtifacts() {
  if (!activeDomain.value) {
    artifacts.value = null
    return
  }
  loadingArtifacts.value = true
  try {
    artifacts.value = await $fetch<ArtifactsResponse>(
      `/api/domains/${encodeURIComponent(activeDomain.value)}/artifacts`,
    )
  }
  catch (err) {
    toast.add({
      title: '加载构建产物预览失败',
      description: extractErrorMessage(err),
      color: 'error',
    })
  }
  finally {
    loadingArtifacts.value = false
  }
}

watch(activeDomain, () => {
  loadArtifacts()
}, { immediate: true })

/**
 * Trigger a Cloudflare build and deploy for the active domain. Use when the user wants to publish saved changes live.
 * @tool confirm
 */
async function handlePublish() {
  const res = await publishActiveDomain()
  if (res) {
    await loadArtifacts()
  }
}

/**
 * Populate sample shortlinks and a demo bio-link card for the active domain. Use when the user wants to initialize demo data on an empty domain.
 * @tool consequential
 */
async function handleQuickSeed() {
  const targetDomain = activeDomain.value || siteDomain.value || 'demo.example.com'
  seeding.value = true
  try {
    await $fetch(`/api/domains/${encodeURIComponent(targetDomain)}/seed`, {
      method: 'POST',
    })
    await refreshDomains()
    selectDomain(targetDomain)
    await loadArtifacts()
    toast.add({
      title: '示例数据已初始化',
      description: `已为 ${targetDomain} 写入 3 条短链与 1 个聚合卡片`,
      color: 'success',
      icon: 'i-lucide-sparkles',
    })
  }
  catch (err) {
    toast.add({
      title: '初始化失败',
      description: extractErrorMessage(err),
      color: 'error',
    })
  }
  finally {
    seeding.value = false
  }
}

async function copyText(text: string, label: string) {
  if (!import.meta.client) return
  await navigator.clipboard.writeText(text)
  toast.add({
    title: `已复制 ${label}`,
    color: 'success',
    duration: 2000,
  })
}

function formatTime(iso?: string | null): string {
  if (!iso) return '从未'
  return new Date(iso).toLocaleString('zh-CN', { hour12: false })
}

const activeAnalyticsProviders = computed(() => {
  if (artifacts.value?.effectiveAnalytics) {
    return listEnabledAnalyticsProviders(artifacts.value.effectiveAnalytics)
  }
  if (!activeDomainItem.value) return []
  return listEnabledAnalyticsProviders(
    activeDomainItem.value.analytics,
    activeDomainItem.value.webAnalyticsToken,
  )
})

const hasActiveAnalytics = computed(() => {
  if (artifacts.value?.effectiveAnalytics) {
    return hasAnyAnalyticsProvider(artifacts.value.effectiveAnalytics)
  }
  if (!activeDomainItem.value) return false
  return hasAnyAnalyticsProvider(
    activeDomainItem.value.analytics,
    activeDomainItem.value.webAnalyticsToken,
  )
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

const artifactTabs = [
  { label: '_redirects 产物预览', value: 'redirects', icon: 'i-lucide-file-code' },
  { label: '_headers 产物预览', value: 'headers', icon: 'i-lucide-shield' },
  { label: '边缘 UA 分流（/_r + /_d）', value: 'tracking', icon: 'i-lucide-activity' },
  { label: '预渲染静态页清单', value: 'cards', icon: 'i-lucide-layers' },
]
</script>

<template>
  <UDashboardPanel id="admin-overview">
    <template #header>
      <UDashboardNavbar title="概览与发布">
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
              :loading="loadingArtifacts"
              @click="loadArtifacts"
            />
            <UButton
              v-if="activeDomainItem"
              icon="i-lucide-rocket"
              :label="activeDomainItem.hasUnpublishedChanges ? '发布变更上线' : '重新触发构建'"
              :color="activeDomainItem.hasUnpublishedChanges ? 'primary' : 'neutral'"
              :variant="activeDomainItem.hasUnpublishedChanges ? 'solid' : 'outline'"
              size="sm"
              :loading="publishing"
              :disabled="!activeDomainItem.hasDeployHook"
              @click="handlePublish"
            />
          </div>
        </template>
      </UDashboardNavbar>
    </template>

    <template #body>
      <div class="mx-auto max-w-6xl space-y-6 p-6">
        <!-- Empty Onboarding -->
        <div
          v-if="!activeDomainItem"
          class="rounded-2xl border border-dashed border-default bg-elevated/60 p-10 text-center"
        >
          <div class="mx-auto mb-4 flex size-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <UIcon name="i-lucide-globe" class="size-6" />
          </div>
          <h2 class="text-lg font-semibold text-highlighted">
            欢迎使用 Redirector 多域名边缘控制台
          </h2>
          <p class="mx-auto mt-2 max-w-md text-sm text-muted">
            当前 D1 数据库中还没有登记域名。您可以先添加一个生产域名并配置 Deploy Hook，或一键初始化示例数据体验完整流程。
          </p>
          <div class="mt-6 flex flex-wrap items-center justify-center gap-3">
            <UButton
              to="/admin/domains"
              label="添加管理域名"
              icon="i-lucide-plus"
              color="primary"
            />
            <UButton
              label="初始化示例数据"
              icon="i-lucide-sparkles"
              color="neutral"
              variant="outline"
              :loading="seeding"
              @click="handleQuickSeed"
            />
          </div>
        </div>

        <template v-else>
          <!-- Domain Banner & Publish State -->
          <div class="flex flex-col justify-between gap-4 rounded-2xl border border-default bg-elevated p-5 sm:flex-row sm:items-center">
            <div class="space-y-1">
              <div class="flex flex-wrap items-center gap-2.5">
                <h2 class="font-mono text-lg font-semibold text-highlighted">
                  {{ activeDomainItem.domain }}
                </h2>
                <UBadge
                  v-if="activeDomainItem.hasUnpublishedChanges"
                  color="warning"
                  variant="subtle"
                  label="有未发布草稿变更"
                />
                <UBadge
                  v-else
                  color="success"
                  variant="subtle"
                  label="线上与 D1 已同步"
                />
                <UBadge
                  v-if="!activeDomainItem.hasDeployHook"
                  color="error"
                  variant="soft"
                  label="未配置 Deploy Hook"
                />
              </div>
              <p class="text-xs text-muted">
                最近修改：{{ formatTime(activeDomainItem.meta.lastModifiedAt) }}
                <span v-if="activeDomainItem.meta.lastModifiedBy">
                  ({{ activeDomainItem.meta.lastModifiedBy }})
                </span>
                · 最近触发构建：{{ formatTime(activeDomainItem.meta.lastPublishedAt) }}
              </p>
              <p
                v-if="activeDomainItem.meta.lastPublishMessage"
                class="text-xs"
                :class="activeDomainItem.meta.lastPublishStatus === 'failed' ? 'text-error' : 'text-muted'"
              >
                发布记录：{{ activeDomainItem.meta.lastPublishMessage }}
              </p>
            </div>

            <div class="flex shrink-0 flex-wrap items-center gap-2">
              <UButton
                v-if="!activeDomainItem.hasDeployHook"
                to="/admin/domains"
                label="配置 Deploy Hook"
                icon="i-lucide-link"
                color="warning"
                variant="soft"
                size="sm"
              />
              <UButton
                v-if="activeDomainItem.meta.routeCount === 0 && activeDomainItem.meta.cardCount === 0"
                label="填充示例数据"
                icon="i-lucide-sparkles"
                color="neutral"
                variant="outline"
                size="sm"
                :loading="seeding"
                @click="handleQuickSeed"
              />
              <UButton
                to="/admin/routes"
                label="管理短链"
                icon="i-lucide-arrow-right-left"
                color="neutral"
                variant="outline"
                size="sm"
              />
              <UButton
                to="/admin/cards"
                label="编辑卡片"
                icon="i-lucide-id-card"
                color="neutral"
                variant="outline"
                size="sm"
              />
            </div>
          </div>

          <!-- KPI Cards -->
          <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div class="rounded-xl border border-default bg-elevated p-4">
              <div class="flex items-center justify-between text-xs text-muted">
                <span>静态边缘跳转</span>
                <UIcon name="i-lucide-zap" class="size-4 text-primary" />
              </div>
              <p class="mt-2 font-mono text-2xl font-bold text-highlighted">
                {{ artifacts?.redirects.staticCount ?? 0 }}
                <span class="text-xs font-normal text-muted">/ {{ CF_MAX_STATIC_REDIRECTS }}</span>
              </p>
              <p class="mt-1 text-xs text-muted">
                零 Worker 调用 · 原生 _redirects
              </p>
            </div>

            <div class="rounded-xl border border-default bg-elevated p-4">
              <div class="flex items-center justify-between text-xs text-muted">
                <span>动态通配 / 占位符</span>
                <UIcon name="i-lucide-asterisk" class="size-4 text-secondary" />
              </div>
              <p class="mt-2 font-mono text-2xl font-bold text-highlighted">
                {{ artifacts?.redirects.dynamicCount ?? 0 }}
                <span class="text-xs font-normal text-muted">/ {{ CF_MAX_DYNAMIC_REDIRECTS }}</span>
              </p>
              <p class="mt-1 text-xs text-muted">
                自动排序在静态规则之后
              </p>
            </div>

            <div class="rounded-xl border border-default bg-elevated p-4">
              <div class="flex items-center justify-between text-xs text-muted">
                <span>预渲染聚合卡片</span>
                <UIcon name="i-lucide-id-card" class="size-4 text-success" />
              </div>
              <p class="mt-2 font-mono text-2xl font-bold text-highlighted">
                {{ artifacts?.prerenderedCards.length ?? 0 }}
              </p>
              <p class="mt-1 text-xs text-muted">
                静态 HTML 缓存 TTL {{ activeDomainItem.cacheMaxAgeSeconds }}s
              </p>
            </div>

            <div class="rounded-xl border border-default bg-elevated p-4">
              <div class="flex items-center justify-between text-xs text-muted">
                <span>配置版本号</span>
                <UIcon name="i-lucide-git-commit-horizontal" class="size-4 text-warning" />
              </div>
              <p class="mt-2 font-mono text-2xl font-bold text-highlighted">
                #{{ activeDomainItem.meta.revision }}
              </p>
              <p class="mt-1 text-xs text-muted">
                已发布版本：#{{ activeDomainItem.meta.lastPublishedRevision }}
              </p>
            </div>
          </div>

          <!-- Validation Errors / Warnings -->
          <UAlert
            v-if="artifacts && artifacts.redirects.errors.length > 0"
            color="error"
            variant="subtle"
            icon="i-lucide-octagon-alert"
            title="构建产物存在阻塞错误（请修复后再发布）"
            :description="artifacts.redirects.errors.map(e => e.message).join('；')"
          />

          <UAlert
            v-if="artifacts && artifacts.redirects.warnings.length > 0"
            color="warning"
            variant="subtle"
            icon="i-lucide-triangle-alert"
            :title="`发现 ${artifacts.redirects.warnings.length} 条缓存与跳转提醒`"
            :description="artifacts.redirects.warnings.slice(0, 3).join('；')"
          />

          <!-- Live Artifact Preview -->
          <div class="rounded-2xl border border-default bg-elevated">
            <div class="flex flex-wrap items-center justify-between gap-3 border-b border-muted px-5 py-3.5">
              <UTabs
                v-model="activeArtifactTab"
                :items="artifactTabs"
                :content="false"
                size="sm"
              />
              <UButton
                v-if="activeArtifactTab === 'redirects' && artifacts"
                label="复制 _redirects"
                icon="i-lucide-copy"
                color="neutral"
                variant="ghost"
                size="xs"
                @click="copyText(artifacts.redirects.content, '_redirects')"
              />
              <UButton
                v-else-if="activeArtifactTab === 'headers' && artifacts"
                label="复制 _headers"
                icon="i-lucide-copy"
                color="neutral"
                variant="ghost"
                size="xs"
                @click="copyText(artifacts.headers.content, '_headers')"
              />
            </div>

            <div class="p-5">
              <div v-if="loadingArtifacts" class="py-10 text-center text-sm text-muted">
                正在生成产物预览...
              </div>

              <pre
                v-else-if="activeArtifactTab === 'redirects'"
                class="max-h-96 overflow-auto rounded-xl border border-muted bg-default p-4 font-mono text-xs leading-relaxed text-default"
              >{{ artifacts?.redirects.content || '# 暂无跳转规则' }}</pre>

              <pre
                v-else-if="activeArtifactTab === 'headers'"
                class="max-h-96 overflow-auto rounded-xl border border-muted bg-default p-4 font-mono text-xs leading-relaxed text-default"
              >{{ artifacts?.headers.content }}</pre>

              <div v-else-if="activeArtifactTab === 'tracking'" class="space-y-4">
                <UAlert
                  v-if="artifacts && artifacts.redirects.trackedRoutes.length > 0 && !hasActiveAnalytics"
                  color="warning"
                  variant="subtle"
                  icon="i-lucide-alert-triangle"
                  title="尚未配置任何统计平台"
                  description="当前有短链开启了浏览器统计页，但域名尚未配置任意多平台统计（Cloudflare Web Analytics / PostHog / Umami / Plausible / GA4 / Custom Beacon）。请前往「域名与 Hook」至少配置一个统计平台，否则统计页将仅直接跳转。"
                />

                <UAlert
                  v-else-if="artifacts && artifacts.redirects.trackedRoutes.length === 0"
                  color="info"
                  variant="subtle"
                  icon="i-lucide-info"
                  title="当前未开启任何统计短链（未生成 /_r/* 兜底规则）"
                  description="若你此前已在 Cloudflare Dashboard 配置了下方规则 1，在取消全部统计短链前请同步停用规则 1，避免非浏览器请求被改写至 /_r/*。"
                />

                <div class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-muted bg-default px-4 py-3 text-xs">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <span class="font-medium text-highlighted">当前域名已启用统计平台：</span>
                    <template v-if="activeAnalyticsProviders.length > 0">
                      <UBadge
                        v-for="provider in activeAnalyticsProviders"
                        :key="provider.id"
                        :color="analyticsBadgeColor(provider.id)"
                        variant="subtle"
                        size="xs"
                        :label="provider.label"
                      />
                    </template>
                    <span v-else class="text-muted">未配置（支持 Cloudflare / PostHog / Umami / Plausible / GA4 / Custom Beacon）</span>
                  </div>
                  <UButton
                    to="/admin/domains"
                    label="配置统计平台"
                    icon="i-lucide-sliders-horizontal"
                    color="neutral"
                    variant="ghost"
                    size="xs"
                  />
                </div>

                <div class="rounded-xl border border-muted bg-default p-4 text-xs text-muted space-y-1.5">
                  <p class="font-medium text-highlighted">
                    工作原理（满血 2,000 静态 + 仅占 1 条动态 /_r/* · 0 Worker 额度 · 完整 curl 与自定义 301/302/307/308）：
                  </p>
                  <p>• <span class="text-default">勾选统计（如 /gh）</span>：构建生成 <code class="font-mono">/gh.html</code>，浏览器访问 <code class="font-mono">/gh</code> 直接 200 展示统计页并上报（0 多余跳转，URL 保持 <code class="font-mono">/gh</code>）；<code class="font-mono">_redirects</code> 仅占 1 行静态 <code class="font-mono">/_r/gh &lt;目标&gt; &lt;状态码&gt;</code>，<code class="font-mono">curl -I /gh</code> 第一跳直接返回自定义 301/302/307/308。</p>
                  <p>• <span class="text-default">未勾选统计（如 /cf）</span>：<code class="font-mono">_redirects</code> 仅占 1 行静态 <code class="font-mono">/cf &lt;目标&gt; &lt;状态码&gt;</code>；浏览器一步直跳，<code class="font-mono">curl -L /cf?a=1</code> 经全局唯一 1 条动态规则 <code class="font-mono">/_r/* /_d/:splat 307</code> 与规则 2 还原路径后原样保留参数并按自定义状态码跳转。</p>
                </div>

                <div v-if="artifacts" class="space-y-4">
                  <div
                    v-for="rule in artifacts.trackingRewriteRules.rules"
                    :key="rule.id"
                    class="space-y-3 rounded-xl border border-default bg-default p-4"
                  >
                    <div class="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p class="text-xs font-semibold text-highlighted">
                          {{ rule.ruleName }}
                        </p>
                        <p class="mt-0.5 text-xs text-muted">
                          {{ rule.purpose }}
                        </p>
                      </div>
                      <UBadge color="success" variant="subtle" size="xs" :label="`Free 规则 ${rule.step}/2 · 0 Worker 额度`" />
                    </div>

                    <div class="space-y-1.5">
                      <div class="flex items-center justify-between gap-2">
                        <span class="text-xs text-muted">Custom filter expression</span>
                        <UButton
                          label="复制过滤表达式"
                          icon="i-lucide-copy"
                          color="neutral"
                          variant="ghost"
                          size="xs"
                          @click="copyText(rule.filterExpression, `规则 ${rule.step} Filter Expression`)"
                        />
                      </div>
                      <pre class="overflow-x-auto rounded-lg border border-muted bg-elevated p-3 font-mono text-[11px] leading-relaxed text-default whitespace-pre-wrap break-all">{{ rule.filterExpression }}</pre>
                    </div>

                    <div class="space-y-1.5">
                      <div class="flex items-center justify-between gap-2">
                        <span class="text-xs text-muted">Path → Rewrite to → Dynamic（Query 选 Preserve）</span>
                        <UButton
                          label="复制重写表达式"
                          icon="i-lucide-copy"
                          color="neutral"
                          variant="ghost"
                          size="xs"
                          @click="copyText(rule.rewritePathExpression, `规则 ${rule.step} Path Rewrite`)"
                        />
                      </div>
                      <pre class="overflow-x-auto rounded-lg border border-muted bg-elevated p-3 font-mono text-xs text-highlighted">{{ rule.rewritePathExpression }}</pre>
                    </div>
                  </div>

                  <ul class="list-disc space-y-1 rounded-xl border border-muted bg-default p-4 pl-8 text-xs text-muted">
                    <li v-for="note in artifacts.trackingRewriteRules.notes" :key="note">
                      {{ note }}
                    </li>
                  </ul>
                </div>

                <div class="space-y-2">
                  <p class="text-xs font-medium text-highlighted">
                    已开启浏览器统计页的短链（{{ artifacts?.redirects.trackedRoutes.length ?? 0 }} 条）
                  </p>
                  <div
                    v-if="artifacts && artifacts.redirects.trackedRoutes.length > 0"
                    class="grid gap-2 sm:grid-cols-2"
                  >
                    <div
                      v-for="item in artifacts.redirects.trackedRoutes"
                      :key="item.source"
                      class="flex items-center justify-between gap-2 rounded-lg border border-muted bg-default px-3.5 py-2.5 font-mono text-xs"
                    >
                      <span class="truncate text-highlighted">{{ item.source }} → {{ item.outputFile }} · {{ item.rawRedirectPath }}</span>
                      <UBadge color="success" variant="soft" size="xs" :label="`${item.status} · ~1.5 KB`" />
                    </div>
                  </div>
                  <p v-else class="text-sm text-muted">
                    当前没有短链开启浏览器统计（所有短链均直接走原生 _redirects 跳转）。前往「短链跳转」编辑规则即可按条勾选。
                  </p>
                </div>
              </div>

              <div v-else class="space-y-4">
                <div class="rounded-xl border border-muted bg-default p-4 text-xs text-muted space-y-1.5">
                  <p class="font-medium text-highlighted">
                    Cloudflare Workers Static Assets 路由隔离策略（自动写入 wrangler.json）：
                  </p>
                  <p>• <code class="font-mono">run_worker_first: ["/api", "/api/*"]</code> — 仅管理接口进入 Worker 执行 Zero Trust JWT 鉴权与 D1 读写（公开域名 <code class="font-mono">ENABLE_ADMIN=false</code> 时自动裁剪为纯 Assets-Only 零脚本模式）。</p>
                  <p>• <code class="font-mono">not_found_handling: "404-page"</code> — 任意无效路径与恶意扫描直接返回静态 <code class="font-mono">404.html</code>，零 Worker 额度消耗。</p>
                  <p>• 短链跳转与预渲染卡片完全由边缘静态层免费无限分发。</p>
                </div>

                <div
                  v-if="artifacts && artifacts.prerenderedCards.length > 0"
                  class="grid gap-2 sm:grid-cols-2"
                >
                  <div
                    v-for="path in artifacts.prerenderedCards"
                    :key="path"
                    class="flex items-center justify-between rounded-lg border border-muted bg-default px-3.5 py-2.5 font-mono text-xs"
                  >
                    <span class="text-highlighted">{{ path }}</span>
                    <UBadge color="success" variant="soft" size="xs" label="SSG" />
                  </div>
                </div>
                <p v-else class="text-sm text-muted">
                  当前域名尚未启用任何预渲染聚合卡片页。
                </p>
              </div>
            </div>
          </div>
        </template>
      </div>
    </template>
  </UDashboardPanel>
</template>
