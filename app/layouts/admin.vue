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

const { locale: adminLocale, initAdminLocale, toggleAdminLocale, t } = useAdminI18n()

onMounted(() => {
  initAdminLocale()
  bootstrap()
})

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
      label: t('nav.overview'),
      icon: 'i-lucide-layout-dashboard',
      to: '/admin',
      exact: true,
      badge: activeDomainItem.value?.hasUnpublishedChanges ? t('badge.unpublished') : undefined,
    },
    {
      label: t('nav.routes'),
      icon: 'i-lucide-arrow-right-left',
      to: '/admin/routes',
      badge: activeDomainItem.value ? String(activeDomainItem.value.meta.routeCount) : undefined,
    },
    {
      label: t('nav.cards'),
      icon: 'i-lucide-id-card',
      to: '/admin/cards',
      badge: activeDomainItem.value ? String(activeDomainItem.value.meta.cardCount) : undefined,
    },
    {
      label: t('nav.domains'),
      icon: 'i-lucide-globe',
      to: '/admin/domains',
      badge: String(domains.value.length),
    },
    {
      label: t('nav.settings'),
      icon: 'i-lucide-settings',
      to: '/admin/settings',
      badge: showZeroTrustLockBanner.value ? t('badge.pendingLock') : undefined,
    },
  ],
  [
    {
      label: t('nav.viewSite'),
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
      class="bg-elevated/40"
      :ui="{
        header: 'border-b border-default',
        body: 'gap-3 py-3',
        footer: 'border-t border-default py-3',
      }"
    >
      <template #header="{ collapsed }">
        <NuxtLink
          to="/admin"
          class="flex w-full items-center gap-2.5 overflow-hidden"
          :class="collapsed ? 'justify-center' : ''"
        >
          <div class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-inverted shadow-xs">
            <UIcon name="i-lucide-waypoints" class="size-4.5" />
          </div>
          <div v-if="!collapsed" class="min-w-0 flex-1">
            <p class="truncate text-sm font-semibold leading-tight tracking-tight text-highlighted">
              Redirector
            </p>
            <p class="truncate text-[11px] leading-tight text-muted">
              Edge Static Control
            </p>
          </div>
        </NuxtLink>
      </template>

      <template #default="{ collapsed }">
        <div v-if="!collapsed" class="w-full shrink-0">
          <USelect
            v-if="domainSelectItems.length > 0"
            v-model="selectedDomainModel"
            :items="domainSelectItems"
            value-key="value"
            label-key="label"
            icon="i-lucide-globe"
            :placeholder="t('sidebar.selectDomain')"
            size="sm"
            class="w-full"
          />
          <UButton
            v-else
            to="/admin/domains"
            :label="t('sidebar.addFirstDomain')"
            icon="i-lucide-plus"
            color="primary"
            variant="soft"
            size="sm"
            block
          />
        </div>

        <UNavigationMenu
          :collapsed="collapsed"
          :items="navItems"
          orientation="vertical"
          tooltip
          popover
        />
      </template>

      <template #footer="{ collapsed }">
        <div
          class="flex w-full flex-col gap-2.5"
          :class="collapsed ? 'items-center' : ''"
        >
          <McpServerModal :collapsed="collapsed" />

          <div
            class="flex w-full items-center gap-1.5"
            :class="collapsed ? 'flex-col justify-center' : 'justify-between'"
          >
            <div v-if="!collapsed" class="min-w-0 flex-1">
              <div class="flex items-center gap-1.5">
                <span
                  class="size-2 shrink-0 rounded-full"
                  :class="
                    authError
                      ? 'bg-error'
                      : loading
                        ? 'bg-neutral animate-pulse'
                        : user?.bypass || authConfigStatus?.needsAccessSetup
                          ? 'bg-warning'
                          : user
                            ? 'bg-success'
                            : 'bg-error'
                  "
                />
                <p class="truncate text-xs font-medium text-highlighted">
                  {{ user?.email || (loading ? t('sidebar.verifying') : t('sidebar.unauthenticated')) }}
                </p>
              </div>
              <p class="mt-0.5 truncate text-[11px] text-muted">
                {{
                  authError
                    ? t('sidebar.authFailed')
                    : loading
                      ? t('sidebar.checkingSession')
                      : user?.bypass
                        ? t('sidebar.localDevMode')
                        : authConfigStatus?.source === 'd1'
                          ? t('sidebar.ztLockedD1')
                          : authConfigStatus?.source === 'env'
                            ? t('sidebar.ztEnv')
                            : t('sidebar.ztPending')
                }}
              </p>
            </div>
            <div class="flex shrink-0 items-center gap-1">
              <UTooltip :text="t('sidebar.switchLangTitle')">
                <UButton
                  :label="adminLocale === 'zh-CN' ? 'EN' : '中'"
                  color="neutral"
                  variant="ghost"
                  size="xs"
                  class="min-w-7 justify-center px-1.5 font-semibold"
                  @click="toggleAdminLocale"
                />
              </UTooltip>
              <UColorModeButton size="sm" />
            </div>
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
          :title="t('auth.deniedTitle')"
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
              :label="t('auth.retry')"
              icon="i-lucide-refresh-cw"
              size="sm"
              @click="bootstrap(true)"
            />
          </div>
        </div>
      </div>
    </div>

    <div v-else class="flex min-h-0 min-w-0 flex-1 flex-col">
      <div
        v-if="showZeroTrustLockBanner"
        class="flex flex-wrap items-center justify-between gap-3 border-b border-warning/30 bg-warning/10 px-4 py-2.5 text-xs"
      >
        <div class="flex items-center gap-2 text-highlighted">
          <UIcon name="i-lucide-shield-alert" class="size-4 shrink-0 text-warning" />
          <span>
            {{ t('auth.firstDeployPrefix') }} <code class="font-mono font-semibold">{{ authConfigStatus?.detectedTeamDomain }}</code> {{ t('auth.firstDeploySuffix') }}
          </span>
        </div>
        <div class="flex items-center gap-2">
          <UButton
            :label="t('auth.lockBtn')"
            icon="i-lucide-lock"
            color="warning"
            size="xs"
            :loading="lockingAccess"
            @click="lockDetectedZeroTrust"
          />
          <UButton
            to="/admin/settings"
            :label="t('auth.goSettings')"
            color="neutral"
            variant="ghost"
            size="xs"
          />
        </div>
      </div>

      <slot />
    </div>
  </UDashboardGroup>
</template>
