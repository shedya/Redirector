import type { StaticSiteBundleFile } from '../../shared/utils/static-site-renderer'

const CF_API_BASE = 'https://api.cloudflare.com/client/v4'
const DEFAULT_COMPATIBILITY_DATE = '2026-12-11'

interface CfApiError {
  code?: number
  message?: string
}

interface CfApiEnvelope<T> {
  success?: boolean
  errors?: CfApiError[]
  result?: T
}

export interface CfAccountSummary {
  id: string
  name: string
}

export interface CfZoneMatch {
  id: string
  name: string
  accountId?: string
  accountName?: string
}

function formatCfErrors(errors?: CfApiError[], fallback = 'Cloudflare API 请求失败'): string {
  const joined = errors
    ?.map(e => [e.message, e.code ? `[code: ${e.code}]` : ''].filter(Boolean).join(' '))
    .filter(Boolean)
    .join('; ')
  return joined || fallback
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunkSize = 0x8000
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize)
    binary += String.fromCharCode(...chunk)
  }
  return btoa(binary)
}

function getFileExtensionForCloudflareHash(assetPath: string): string {
  const normalized = assetPath.split('/').pop() || ''
  const dotIdx = normalized.lastIndexOf('.')
  if (dotIdx <= 0 || dotIdx === normalized.length - 1) return ''
  return normalized.slice(dotIdx + 1)
}

/**
 * Matches Wrangler's exact Static Assets manifest hash algorithm:
 * `sha256(base64Content + fileExtension).slice(0, 32)` (32 hex chars).
 */
export async function computeCloudflareAssetHash(
  contentBytes: Uint8Array,
  assetPath: string,
): Promise<{ hash: string, size: number, base64: string }> {
  const base64 = bytesToBase64(contentBytes)
  const ext = getFileExtensionForCloudflareHash(assetPath)
  const hashInput = new TextEncoder().encode(base64 + ext)
  const digest = await crypto.subtle.digest('SHA-256', hashInput)
  const digestBytes = new Uint8Array(digest)
  let hex = ''
  for (let i = 0; i < 16; i++) {
    hex += digestBytes[i]!.toString(16).padStart(2, '0')
  }
  return {
    hash: hex,
    size: contentBytes.byteLength,
    base64,
  }
}

export async function listCfAccounts(params: {
  apiToken: string
  fetcher?: typeof fetch
}): Promise<CfAccountSummary[]> {
  const fetcher = params.fetcher ?? fetch
  const res = await fetcher(`${CF_API_BASE}/accounts?per_page=50`, {
    headers: {
      Authorization: `Bearer ${params.apiToken}`,
    },
  })
  const payload = await res.json().catch(() => null) as CfApiEnvelope<Array<{ id?: string, name?: string }>> | null
  if (!res.ok || !payload?.success) {
    throw new Error(
      `无法读取 Cloudflare 账号列表（${formatCfErrors(payload?.errors, `HTTP ${res.status}`)}），请检查 Token 的 Account Settings Read 权限`,
    )
  }
  return (payload.result ?? [])
    .filter((a): a is { id: string, name?: string } => Boolean(a.id))
    .map(a => ({ id: a.id, name: a.name?.trim() || a.id }))
}

/**
 * Walks hostname suffixes (e.g. `go.btw.cx` -> `btw.cx`) against Cloudflare Zones API.
 * When `accountId` is omitted, searches across all accounts accessible to the API Token
 * and returns the owning `accountId` as well — enabling zero-config multi-account deploys!
 */
export async function lookupCfZoneForHostname(params: {
  apiToken: string
  hostname: string
  accountId?: string
  fetcher?: typeof fetch
}): Promise<{ zone: CfZoneMatch | null, error?: string }> {
  const fetcher = params.fetcher ?? fetch
  const hostname = params.hostname.trim().toLowerCase()
  const labels = hostname.split('.').filter(Boolean)
  if (labels.length < 2) {
    return { zone: null }
  }

  for (let i = 0; i <= labels.length - 2; i++) {
    const candidate = labels.slice(i).join('.')
    const query = new URLSearchParams({
      name: candidate,
      per_page: '5',
    })
    if (params.accountId?.trim()) {
      query.set('account.id', params.accountId.trim())
    }
    const res = await fetcher(`${CF_API_BASE}/zones?${query.toString()}`, {
      headers: {
        Authorization: `Bearer ${params.apiToken}`,
      },
    })
    const payload = await res.json().catch(() => null) as CfApiEnvelope<Array<{
      id?: string
      name?: string
      account?: { id?: string, name?: string }
    }>> | null

    if (!res.ok || !payload?.success) {
      return {
        zone: null,
        error: formatCfErrors(payload?.errors, `HTTP ${res.status}`),
      }
    }
    const first = payload.result?.[0]
    if (first?.id && first.name) {
      return {
        zone: {
          id: first.id,
          name: first.name,
          accountId: first.account?.id,
          accountName: first.account?.name,
        },
      }
    }
  }

  return { zone: null }
}

export interface ResolvedCfAccount {
  accountId: string
  source: 'domain' | 'zone' | 'global' | 'single-account'
  zone?: CfZoneMatch
}

/**
 * Resolves the target Cloudflare Account ID for deploying a domain:
 * 1. Explicit per-domain `domainAccountId` (highest priority)
 * 2. Auto-detect owning account via Cloudflare Zone lookup for `hostname` (supports multi-account domains automatically!)
 * 3. Global fallback `globalAccountId` (from system settings or env)
 * 4. Single-account auto-discovery via `/accounts`
 */
export async function resolveCfAccountId(params: {
  apiToken: string
  domainAccountId?: string
  globalAccountId?: string
  explicitAccountId?: string
  hostname?: string
  fetcher?: typeof fetch
}): Promise<ResolvedCfAccount> {
  const fetcher = params.fetcher ?? fetch
  const domainAcc = params.domainAccountId?.trim()
  if (domainAcc) {
    return { accountId: domainAcc, source: 'domain' }
  }

  // Multi-account magic: if hostname is hosted on Cloudflare in ANY account the token can see,
  // automatically deploy directly into the account that owns that domain's Zone!
  if (params.hostname?.trim()) {
    const lookedUp = await lookupCfZoneForHostname({
      apiToken: params.apiToken,
      hostname: params.hostname,
      fetcher,
    })
    if (lookedUp.zone?.accountId) {
      return {
        accountId: lookedUp.zone.accountId,
        source: 'zone',
        zone: lookedUp.zone,
      }
    }
  }

  const globalAcc = params.globalAccountId?.trim() || params.explicitAccountId?.trim()
  if (globalAcc) {
    return { accountId: globalAcc, source: 'global' }
  }

  const accounts = await listCfAccounts({ apiToken: params.apiToken, fetcher })
  if (accounts.length === 1 && accounts[0]?.id) {
    return { accountId: accounts[0].id, source: 'single-account' }
  }
  if (accounts.length === 0) {
    throw new Error('当前 API Token 未关联任何 Cloudflare Account，请在「系统设置」或该域名配置中指定 Account ID')
  }
  const previewNames = accounts.slice(0, 5).map(a => `${a.name} (${a.id.slice(0, 8)}...)`).join('、')
  throw new Error(
    `当前 API Token 可访问 ${accounts.length} 个账号（${previewNames}），且未能在 Zone 中自动匹配到 "${params.hostname || '目标域名'}"，请在该域名编辑页或「系统设置」中选择目标 Cloudflare 账号`,
  )
}

export interface DeployAssetsOnlyWorkerParams {
  apiToken: string
  accountId: string
  workerName: string
  files: StaticSiteBundleFile[]
  redirectsContent: string
  headersContent: string
  compatibilityDate?: string
  fetcher?: typeof fetch
}

export interface DeployAssetsOnlyWorkerResult {
  workerName: string
  accountId: string
  totalFiles: number
  uploadedFiles: number
  reusedFiles: number
  bucketsUploaded: number
}

/**
 * Deploys a pure Assets-Only Cloudflare Worker (NO `main_module` script, 0 Worker quota)
 * using the official 3-step Workers Static Assets Direct Upload API.
 */
export async function deployAssetsOnlyWorker(
  params: DeployAssetsOnlyWorkerParams,
): Promise<DeployAssetsOnlyWorkerResult> {
  const fetcher = params.fetcher ?? fetch
  const encoder = new TextEncoder()

  // Step 1: Build manifest (CRITICAL: never include /_redirects or /_headers in manifest)
  const manifest: Record<string, { hash: string, size: number }> = {}
  const assetByHash = new Map<string, { base64: string, contentType: string, path: string }>()

  for (const file of params.files) {
    const cleanPath = file.path.startsWith('/') ? file.path : `/${file.path}`
    if (cleanPath === '/_redirects' || cleanPath === '/_headers') continue
    const bytes = encoder.encode(file.content)
    const { hash, size, base64 } = await computeCloudflareAssetHash(bytes, cleanPath)
    manifest[cleanPath] = { hash, size }
    if (!assetByHash.has(hash)) {
      assetByHash.set(hash, {
        base64,
        contentType: file.contentType || 'application/octet-stream',
        path: cleanPath,
      })
    }
  }

  // Step 2: Create assets upload session
  const sessionUrl = `${CF_API_BASE}/accounts/${encodeURIComponent(params.accountId)}/workers/scripts/${encodeURIComponent(params.workerName)}/assets-upload-session`
  const sessionRes = await fetcher(sessionUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.apiToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ manifest }),
  })
  const sessionPayload = await sessionRes.json().catch(() => null) as CfApiEnvelope<{
    jwt?: string
    buckets?: string[][]
  }> | null

  if (!sessionRes.ok || !sessionPayload?.success || !sessionPayload.result?.jwt) {
    throw new Error(
      `创建 Static Assets 上传会话失败：${formatCfErrors(sessionPayload?.errors, `HTTP ${sessionRes.status}`)}`,
    )
  }

  const uploadJwt = sessionPayload.result.jwt
  const buckets = Array.isArray(sessionPayload.result.buckets) ? sessionPayload.result.buckets : []
  let completionJwt = uploadJwt
  let uploadedFiles = 0

  // Step 3: Upload only changed buckets (when buckets is empty, uploadJwt IS completionJwt)
  for (const bucket of buckets) {
    const form = new FormData()
    for (const hash of bucket) {
      const entry = assetByHash.get(hash)
      if (!entry) {
        throw new Error(`上传资产缺失哈希 ${hash}`)
      }
      const filePart = new File([entry.base64], hash, { type: entry.contentType })
      form.append(hash, filePart, hash)
      uploadedFiles++
    }

    const uploadRes = await fetcher(
      `${CF_API_BASE}/accounts/${encodeURIComponent(params.accountId)}/workers/assets/upload?base64=true`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${uploadJwt}`,
        },
        body: form,
      },
    )
    const uploadPayload = await uploadRes.json().catch(() => null) as CfApiEnvelope<{ jwt?: string }> | null
    if (!uploadRes.ok || !uploadPayload?.success) {
      throw new Error(
        `上传静态资产分片失败：${formatCfErrors(uploadPayload?.errors, `HTTP ${uploadRes.status}`)}`,
      )
    }
    if (uploadPayload.result?.jwt) {
      completionJwt = uploadPayload.result.jwt
    }
  }

  // Step 4: Deploy pure Assets-Only Worker (metadata only, NO JS script!)
  const metadata = {
    assets: {
      jwt: completionJwt,
      config: {
        html_handling: 'auto-trailing-slash',
        not_found_handling: '404-page',
        _redirects: params.redirectsContent,
        _headers: params.headersContent,
      },
    },
    compatibility_date: params.compatibilityDate ?? DEFAULT_COMPATIBILITY_DATE,
  }

  const deployForm = new FormData()
  deployForm.append(
    'metadata',
    new File([JSON.stringify(metadata)], 'metadata.json', { type: 'application/json' }),
  )

  const deployUrl = `${CF_API_BASE}/accounts/${encodeURIComponent(params.accountId)}/workers/scripts/${encodeURIComponent(params.workerName)}`
  const deployRes = await fetcher(deployUrl, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${params.apiToken}`,
    },
    body: deployForm,
  })
  const deployPayload = await deployRes.json().catch(() => null) as CfApiEnvelope<unknown> | null
  if (!deployRes.ok || !deployPayload?.success) {
    throw new Error(
      `部署静态 Worker "${params.workerName}" 失败：${formatCfErrors(deployPayload?.errors, `HTTP ${deployRes.status}`)}`,
    )
  }

  const totalFiles = Object.keys(manifest).length
  return {
    workerName: params.workerName,
    accountId: params.accountId,
    totalFiles,
    uploadedFiles,
    reusedFiles: Math.max(0, totalFiles - uploadedFiles),
    bucketsUploaded: buckets.length,
  }
}

export interface AttachWorkerCustomDomainResult {
  status: 'bound' | 'skipped' | 'warning'
  hostname: string
  zoneName?: string
  message: string
}

/**
 * Attempts to locate the Cloudflare Zone for `hostname` and attach it as a Worker Custom Domain.
 * Non-fatal by design: if the token lacks Zone permissions or the domain is not on Cloudflare,
 * returns `status: 'warning' | 'skipped'` without failing the Assets deployment.
 */
export async function attachWorkerCustomDomain(params: {
  apiToken: string
  accountId: string
  workerName: string
  hostname: string
  preloadedZone?: CfZoneMatch
  fetcher?: typeof fetch
}): Promise<AttachWorkerCustomDomainResult> {
  const fetcher = params.fetcher ?? fetch
  const hostname = params.hostname.trim().toLowerCase()
  const labels = hostname.split('.').filter(Boolean)

  if (labels.length < 2) {
    return {
      status: 'skipped',
      hostname,
      message: `域名 "${hostname}" 无法匹配 Cloudflare Zone，跳过自动绑定`,
    }
  }

  let matchedZone: CfZoneMatch | null = null
  let zoneLookupError = ''

  if (
    params.preloadedZone
    && (!params.preloadedZone.accountId || params.preloadedZone.accountId === params.accountId)
  ) {
    matchedZone = params.preloadedZone
  }
  else {
    const res = await lookupCfZoneForHostname({
      apiToken: params.apiToken,
      hostname,
      accountId: params.accountId,
      fetcher,
    })
    matchedZone = res.zone
    zoneLookupError = res.error || ''
  }

  if (!matchedZone) {
    return {
      status: 'warning',
      hostname,
      message: zoneLookupError
        ? `未自动绑定自定义域名（查询 Zone 权限不足或失败：${zoneLookupError}）`
        : `未在账号 ${params.accountId.slice(0, 8)}... 中找到 ${hostname} 对应的 Zone，请确认域名所属账号或手动绑定`,
    }
  }

  const bindRes = await fetcher(
    `${CF_API_BASE}/accounts/${encodeURIComponent(params.accountId)}/workers/domains`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${params.apiToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        hostname,
        service: params.workerName,
        environment: 'production',
        zone_id: matchedZone.id,
      }),
    },
  )
  const bindPayload = await bindRes.json().catch(() => null) as CfApiEnvelope<unknown> | null
  if (!bindRes.ok || !bindPayload?.success) {
    return {
      status: 'warning',
      hostname,
      zoneName: matchedZone.name,
      message: `静态资产已上线，但自动绑定自定义域名 ${hostname} 失败（${formatCfErrors(bindPayload?.errors, `HTTP ${bindRes.status}`)}），请检查 Token 的 Zone → Workers Routes Edit 权限`,
    }
  }

  return {
    status: 'bound',
    hostname,
    zoneName: matchedZone.name,
    message: `已自动绑定自定义域名 ${hostname}（Zone: ${matchedZone.name}）`,
  }
}
