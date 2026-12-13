import type { RedirectStatus } from '~~/shared/schemas/common'
import type { DomainAnalytics, DomainMeta, PublicDomainConfig } from '~~/shared/schemas/domain'
import { createDefaultDomainAnalytics } from '~~/shared/utils/analytics'

export interface EnrichedDomainItem extends PublicDomainConfig {
  meta: DomainMeta
  hasUnpublishedChanges: boolean
}

export interface AuthUserInfo {
  email: string
  sub: string
  bypass?: boolean
  configSource?: 'env' | 'd1' | 'unconfigured'
  needsAccessSetup?: boolean
  detectedTeamDomain?: string
  detectedAud?: string
}

export interface AuthConfigStatus {
  configured: boolean
  source: 'env' | 'd1' | 'unconfigured'
  needsAccessSetup: boolean
  detectedTeamDomain: string | null
  detectedAud: string | null
}

export interface McpServerStatus {
  enabled: boolean
  hasToken: boolean
  tokenPreview?: string
}

export interface SystemDefaultsState {
  defaultRedirectStatus: RedirectStatus
  defaultCacheMaxAgeSeconds: number
  defaultAnalytics: DomainAnalytics
}

const ACTIVE_DOMAIN_STORAGE_KEY = 'redirector:active-domain'

export function extractErrorMessage(err: unknown, fallback = '操作失败'): string {
  if (!err || typeof err !== 'object') return fallback
  const e = err as {
    data?: { statusMessage?: string, message?: string }
    statusMessage?: string
    message?: string
  }
  return e.data?.message || e.data?.statusMessage || e.message || e.statusMessage || fallback
}

export function useAdminState() {
  const user = useState<AuthUserInfo | null>('admin:user', () => null)
  const siteDomain = useState<string | null>('admin:siteDomain', () => null)
  const hasDirectDeploy = useState<boolean>('admin:hasDirectDeploy', () => false)
  const mcpStatus = useState<McpServerStatus>('admin:mcpStatus', () => ({
    enabled: true,
    hasToken: false,
  }))
  const authConfigStatus = useState<AuthConfigStatus | null>('admin:authConfigStatus', () => null)
  const systemDefaults = useState<SystemDefaultsState>('admin:systemDefaults', () => ({
    defaultRedirectStatus: 302,
    defaultCacheMaxAgeSeconds: 60,
    defaultAnalytics: createDefaultDomainAnalytics(),
  }))
  const domains = useState<EnrichedDomainItem[]>('admin:domains', () => [])
  const activeDomain = useState<string>('admin:activeDomain', () => '')
  const bootstrapped = useState<boolean>('admin:bootstrapped', () => false)
  const loading = useState<boolean>('admin:loading', () => false)
  const publishing = useState<boolean>('admin:publishing', () => false)
  const lockingAccess = useState<boolean>('admin:lockingAccess', () => false)
  const authError = useState<string | null>('admin:authError', () => null)

  const toast = useToast()

  const activeDomainItem = computed<EnrichedDomainItem | null>(() => {
    return domains.value.find(d => d.domain === activeDomain.value) ?? null
  })

  function canPublishDomain(item: Pick<EnrichedDomainItem, 'hasDeployHook'> | null | undefined): boolean {
    if (!item) return false
    return hasDirectDeploy.value || Boolean(item.hasDeployHook)
  }

  const canPublishActiveDomain = computed(() => canPublishDomain(activeDomainItem.value))

  function selectDomain(domain: string) {
    activeDomain.value = domain
    if (import.meta.client) {
      localStorage.setItem(ACTIVE_DOMAIN_STORAGE_KEY, domain)
    }
  }

  async function refreshDomains() {
    const res = await $fetch<{
      domains: EnrichedDomainItem[]
      defaultDomain: string | null
    }>('/api/domains')

    domains.value = res.domains

    const stored = import.meta.client ? localStorage.getItem(ACTIVE_DOMAIN_STORAGE_KEY) : null
    const candidates = [activeDomain.value, stored, res.defaultDomain, res.domains[0]?.domain]
    const matched = candidates.find(c => c && res.domains.some(d => d.domain === c))

    if (matched) {
      selectDomain(matched)
    }
    else if (res.domains[0]) {
      selectDomain(res.domains[0].domain)
    }
    else if (res.defaultDomain) {
      activeDomain.value = res.defaultDomain
    }
  }

  async function refreshAuthSession() {
    const me = await $fetch<{
      user: AuthUserInfo | null
      siteDomain: string | null
      adminEnabled: boolean
      hasDirectDeploy?: boolean
      mcp?: McpServerStatus
      authConfigStatus?: AuthConfigStatus
      defaults?: SystemDefaultsState
    }>('/api/auth/me')
    user.value = me.user
    siteDomain.value = me.siteDomain
    hasDirectDeploy.value = Boolean(me.hasDirectDeploy)
    if (me.mcp) {
      mcpStatus.value = me.mcp
    }
    authConfigStatus.value = me.authConfigStatus ?? null
    if (me.defaults) {
      systemDefaults.value = me.defaults
    }
  }

  async function bootstrap(force = false) {
    if (bootstrapped.value && !force) return
    loading.value = true
    authError.value = null
    try {
      await refreshAuthSession()
      await refreshDomains()
      bootstrapped.value = true
    }
    catch (err) {
      authError.value = extractErrorMessage(err, '无法通过 Cloudflare Zero Trust 鉴权或连接管理 API')
    }
    finally {
      loading.value = false
    }
  }

  async function lockDetectedZeroTrust() {
    const teamDomain = authConfigStatus.value?.detectedTeamDomain
    const aud = authConfigStatus.value?.detectedAud
    if (!teamDomain || !aud) return false

    lockingAccess.value = true
    try {
      const current = await $fetch<{ settings: Record<string, unknown> }>('/api/settings')
      await $fetch('/api/settings', {
        method: 'PUT',
        body: {
          ...current.settings,
          cfAccessTeamDomain: teamDomain,
          cfAccessAud: aud,
        },
      })
      await refreshAuthSession()
      toast.add({
        title: 'Zero Trust Access 已锁定到后台 D1',
        description: `${teamDomain}（无需再配置环境变量）`,
        color: 'success',
        icon: 'i-lucide-shield-check',
      })
      return true
    }
    catch (err) {
      toast.add({
        title: '锁定 Zero Trust 失败',
        description: extractErrorMessage(err),
        color: 'error',
      })
      return false
    }
    finally {
      lockingAccess.value = false
    }
  }

  const unpublishedDomains = computed<EnrichedDomainItem[]>(() => {
    return domains.value.filter(d => d.hasUnpublishedChanges)
  })

  async function publishDomain(targetDomain: string, opts?: { silentSuccessToast?: boolean }) {
    if (!targetDomain) return null
    publishing.value = true
    try {
      const res = await $fetch<{
        ok: boolean
        mode: 'direct' | 'hook'
        domain: string
        workerName?: string
        hookStatus?: number
        deployResult?: {
          workerName: string
          totalFiles: number
          uploadedFiles: number
        }
        domainBinding?: {
          status: 'bound' | 'skipped' | 'warning'
          hostname: string
          message: string
        }
        meta: DomainMeta
        summary: {
          staticRedirects: number
          dynamicRedirects: number
          trackedPages?: number
          enabledCards: number
          totalFiles?: number
          warnings: string[]
        }
      }>(`/api/domains/${encodeURIComponent(targetDomain)}/publish`, {
        method: 'POST',
      })

      if (!opts?.silentSuccessToast) {
        if (res.mode === 'direct') {
          const bindInfo = res.domainBinding?.status === 'bound'
            ? ` · 已绑定 ${res.domainBinding.hostname}`
            : (res.domainBinding?.status === 'warning' ? ` · ${res.domainBinding.message}` : '')
          toast.add({
            title: `${res.domain} 已一键直推上线`,
            description: `Worker: ${res.workerName} · ${res.summary.staticRedirects} 条短链 · ${res.summary.enabledCards} 张卡片 · ${res.deployResult?.totalFiles ?? 0} 个静态文件${bindInfo}`,
            color: res.domainBinding?.status === 'warning' ? 'warning' : 'success',
            icon: 'i-lucide-rocket',
          })
        }
        else {
          toast.add({
            title: `已触发 ${res.domain} 构建发布`,
            description: `静态跳转 ${res.summary.staticRedirects} 条 · 动态 ${res.summary.dynamicRedirects} 条 · 卡片 ${res.summary.enabledCards} 个`,
            color: 'success',
            icon: 'i-lucide-rocket',
          })
        }
      }

      await refreshDomains()
      return res
    }
    catch (err) {
      toast.add({
        title: `${targetDomain} 发布失败`,
        description: extractErrorMessage(err),
        color: 'error',
        icon: 'i-lucide-alert-circle',
      })
      await refreshDomains().catch(() => {})
      return null
    }
    finally {
      publishing.value = false
    }
  }

  async function publishActiveDomain() {
    if (!activeDomain.value) return null
    return publishDomain(activeDomain.value)
  }

  async function publishAllUnpublishedDomains() {
    const targets = unpublishedDomains.value.filter(d => canPublishDomain(d))
    if (targets.length === 0) return []
    if (targets.length === 1) {
      const single = await publishDomain(targets[0]!.domain)
      return single ? [single] : []
    }

    const succeeded: string[] = []
    for (const item of targets) {
      const res = await publishDomain(item.domain, { silentSuccessToast: true })
      if (res) succeeded.push(item.domain)
    }

    if (succeeded.length > 0) {
      toast.add({
        title: `已推送部署 ${succeeded.length}/${targets.length} 个域名`,
        description: succeeded.join('、'),
        color: succeeded.length === targets.length ? 'success' : 'warning',
        icon: 'i-lucide-rocket',
      })
    }
    return succeeded
  }

  return {
    user,
    siteDomain,
    hasDirectDeploy,
    mcpStatus,
    authConfigStatus,
    systemDefaults,
    domains,
    unpublishedDomains,
    activeDomain,
    activeDomainItem,
    canPublishActiveDomain,
    canPublishDomain,
    bootstrapped,
    loading,
    publishing,
    lockingAccess,
    authError,
    selectDomain,
    refreshDomains,
    refreshAuthSession,
    bootstrap,
    lockDetectedZeroTrust,
    publishDomain,
    publishActiveDomain,
    publishAllUnpublishedDomains,
  }
}
