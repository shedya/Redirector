<script setup lang="ts">
import type { NavigationMenuItem } from '@nuxt/ui'

const {
  user,
  authConfigStatus,
  domains,
  activeDomain,
  activeDomainItem,
  loading,
  lockingAccess,
  authError,
  selectDomain,
  bootstrap,
  lockDetectedZeroTrust,
} = useAdminState()

onMounted(() => {
  bootstrap()
})

useAdminWebMcp()

const showZeroTrustLockBanner = computed(() => {
  return Boolean(
    !authError.value
    && authConfigStatus.value?.needsAccessSetup
    && authConfigStatus.value?.detectedTeamDomain
    && authConfigStatus.value?.detectedAud
    && !user.value?.bypass,
  )
})

const navItems = computed<NavigationMenuItem[][]>(() => [
  [
    {
      label: '概览与发布',
      icon: 'i-lucide-layout-dashboard',
      to: '/admin',
      exact: true,
      badge: activeDomainItem.value?.hasUnpublishedChanges ? '待发布' : undefined,
    },
    {
      label: '短链跳转',
      icon: 'i-lucide-arrow-right-left',
      to: '/admin/routes',
      badge: activeDomainItem.value ? String(activeDomainItem.value.meta.routeCount) : undefined,
    },
    {
      label: '聚合卡片页',
      icon: 'i-lucide-id-card',
      to: '/admin/cards',
      badge: activeDomainItem.value ? String(activeDomainItem.value.meta.cardCount) : undefined,
    },
    {
      label: '域名与 Hook',
      icon: 'i-lucide-globe',
      to: '/admin/domains',
      badge: String(domains.value.length),
    },
    {
      label: '系统设置',
      icon: 'i-lucide-settings',
      to: '/admin/settings',
      badge: showZeroTrustLockBanner.value ? '待锁定' : undefined,
    },
  ],
  [
    {
      label: '查看当前站点首页',
      icon: 'i-lucide-external-link',
      to: '/',
      target: '_blank',
    },
  ],
])

const domainSelectItems = computed(() => {
  return domains.value.map(d => ({
    label: d.domain,
    value: d.domain,
    description: d.displayName !== d.domain ? d.displayName : undefined,
  }))
})

const selectedDomainModel = computed({
  get: () => activeDomain.value,
  set: (val: string) => {
    if (val) selectDomain(val)
  },
})
</script>

<template>
  <UDashboardGroup unit="rem">
    <UDashboardSidebar
      collapsible
      resizable
      :min-size="14"
      :default-size="16.5"
      :max-size="22"
      class="border-r border-default bg-elevated/40"
    >
      <template #header="{ collapsed }">
        <div class="flex w-full flex-col gap-3">
          <div class="flex items-center gap-2.5 px-1">
            <div class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-inverted shadow-xs">
              <UIcon name="i-lucide-waypoints" class="size-4.5" />
            </div>
            <div v-if="!collapsed" class="min-w-0 flex-1">
              <p class="truncate text-sm font-semibold tracking-tight text-highlighted">
                Redirector
              </p>
              <p class="truncate text-[11px] text-muted">
                Edge Static Control
              </p>
            </div>
          </div>

          <div v-if="!collapsed" class="w-full">
            <USelect
              v-if="domainSelectItems.length > 0"
              v-model="selectedDomainModel"
              :items="domainSelectItems"
              value-key="value"
              label-key="label"
              icon="i-lucide-globe"
              placeholder="选择管理域名"
              size="sm"
              class="w-full"
            />
            <UButton
              v-else
              to="/admin/domains"
              label="添加第一个域名"
              icon="i-lucide-plus"
              color="primary"
              variant="soft"
              size="sm"
              block
            />
          </div>
        </div>
      </template>

      <template #default="{ collapsed }">
        <UNavigationMenu
          :collapsed="collapsed"
          :items="navItems"
          orientation="vertical"
          tooltip
          popover
        />
      </template>

      <template #footer="{ collapsed }">
        <div class="flex w-full flex-col gap-2 border-t border-muted pt-2.5">
          <WebMcpStatusModal :collapsed="collapsed" />

          <div class="flex w-full items-center justify-between gap-2">
            <div v-if="!collapsed" class="min-w-0 flex-1">
              <div class="flex items-center gap-1.5">
                <span
                  class="size-2 shrink-0 rounded-full"
                  :class="user?.bypass ? 'bg-warning' : authConfigStatus?.needsAccessSetup ? 'bg-warning' : 'bg-success'"
                />
                <p class="truncate text-xs font-medium text-highlighted">
                  {{ user?.email || (loading ? '验证中...' : '未认证') }}
                </p>
              </div>
              <p class="mt-0.5 truncate text-[11px] text-muted">
                {{
                  user?.bypass
                    ? '本地开发模式（免 .dev.vars）'
                    : authConfigStatus?.source === 'd1'
                      ? 'Zero Trust · D1 已锁定'
                      : authConfigStatus?.source === 'env'
                        ? 'Zero Trust · 环境变量'
                        : 'Zero Trust · 待锁定'
                }}
              </p>
            </div>
            <UColorModeButton size="sm" />
          </div>
        </div>
      </template>
    </UDashboardSidebar>

    <div
      v-if="authError"
      class="flex flex-1 items-center justify-center p-6"
    >
      <div class="w-full max-w-lg space-y-4">
        <UAlert
          color="error"
          variant="subtle"
          icon="i-lucide-shield-alert"
          title="管理 API 鉴权未通过"
          :description="authError"
        />
        <div class="rounded-xl border border-default bg-elevated p-5 text-sm text-muted space-y-2">
          <p class="font-medium text-highlighted">
            零环境变量接入步骤：
          </p>
          <ul class="list-disc space-y-1 pl-5">
            <li>生产环境：在 Cloudflare Zero Trust Access 中为当前后台域名及 <code class="font-mono text-xs">*.workers.dev</code> 启用保护策略，刷新本页即可在「系统设置」一键绑定锁定（无需配置环境变量）。</li>
            <li>若此前在后台误填了 Zero Trust 参数导致无法进入，可在 Cloudflare Worker 运行时临时配置 <code class="font-mono text-xs">CF_ACCESS_TEAM_DOMAIN</code> 与 <code class="font-mono text-xs">CF_ACCESS_AUD</code> 进行紧急覆盖。</li>
            <li>本地开发：直接通过 <code class="font-mono text-xs">localhost</code> 启动 <code class="font-mono text-xs">pnpm dev</code> 即可自动免鉴权进入，无需填写 <code class="font-mono text-xs">.dev.vars</code>。</li>
          </ul>
          <div class="pt-2">
            <UButton
              label="重新验证"
              icon="i-lucide-refresh-cw"
              size="sm"
              @click="bootstrap(true)"
            />
          </div>
        </div>
      </div>
    </div>

    <div v-else class="flex min-w-0 flex-1 flex-col">
      <div
        v-if="showZeroTrustLockBanner"
        class="flex flex-wrap items-center justify-between gap-3 border-b border-warning/30 bg-warning/10 px-4 py-2.5 text-xs"
      >
        <div class="flex items-center gap-2 text-highlighted">
          <UIcon name="i-lucide-shield-alert" class="size-4 shrink-0 text-warning" />
          <span>
            首次部署：已通过 <code class="font-mono font-semibold">{{ authConfigStatus?.detectedTeamDomain }}</code> 验签，建议立即锁定到后台 D1（无需填写环境变量）。
          </span>
        </div>
        <div class="flex items-center gap-2">
          <UButton
            label="一键锁定 Zero Trust"
            icon="i-lucide-lock"
            color="warning"
            size="xs"
            :loading="lockingAccess"
            @click="lockDetectedZeroTrust"
          />
          <UButton
            to="/admin/settings"
            label="前往系统设置"
            color="neutral"
            variant="ghost"
            size="xs"
          />
        </div>
      </div>

      <slot />
    </div>

    <AgentActivityBar />
  </UDashboardGroup>
</template>
