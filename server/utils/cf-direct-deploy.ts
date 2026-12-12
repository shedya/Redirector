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

export async function resolveCfAccountId(params: {
  apiToken: string
  explicitAccountId?: string
  fetcher?: typeof fetch
}): Promise<string> {
  const explicit = params.explicitAccountId?.trim()
  if (explicit) return explicit

  const fetcher = params.fetcher ?? fetch
  const res = await fetcher(`${CF_API_BASE}/accounts?per_page=5`, {
    headers: {
      Authorization: `Bearer ${params.apiToken}`,
    },
  })
  const payload = await res.json().catch(() => null) as CfApiEnvelope<Array<{ id?: string, name?: string }>> | null
  if (!res.ok || !payload?.success) {
    throw new Error(
      `无法自动获取 Cloudflare Account ID（${formatCfErrors(payload?.errors, `HTTP ${res.status}`)}），请检查 Token 的 Account Settings Read 权限或在「系统设置」中手动填写 Account ID`,
    )
  }
  const accounts = (payload.result ?? []).filter(a => Boolean(a.id))
  if (accounts.length === 1 && accounts[0]?.id) {
    return accounts[0].id
  }
  if (accounts.length === 0) {
    throw new Error('当前 API Token 未关联任何 Cloudflare Account，请在「系统设置」中手动填写 Cloudflare Account ID')
  }
  throw new Error(`当前 API Token 可访问多个 Cloudflare 账号（${accounts.length} 个），请在「系统设置」中显式填写 Cloudflare Account ID`)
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

  let matchedZone: { id: string, name: string } | null = null
  let zoneLookupError = ''

  for (let i = 0; i <= labels.length - 2; i++) {
    const candidate = labels.slice(i).join('.')
    const res = await fetcher(
      `${CF_API_BASE}/zones?name=${encodeURIComponent(candidate)}&account.id=${encodeURIComponent(params.accountId)}&per_page=1`,
      {
        headers: {
          Authorization: `Bearer ${params.apiToken}`,
        },
      },
    )
    const payload = await res.json().catch(() => null) as CfApiEnvelope<Array<{ id?: string, name?: string }>> | null
    if (!res.ok || !payload?.success) {
      zoneLookupError = formatCfErrors(payload?.errors, `HTTP ${res.status}`)
      break
    }
    const first = payload.result?.[0]
    if (first?.id && first.name) {
      matchedZone = { id: first.id, name: first.name }
      break
    }
  }

  if (!matchedZone) {
    return {
      status: 'warning',
      hostname,
      message: zoneLookupError
        ? `未自动绑定自定义域名（查询 Zone 权限不足或失败：${zoneLookupError}）`
        : `未在当前 Cloudflare 账号找到 ${hostname} 对应的 Zone，请确认域名已托管在 Cloudflare 或手动绑定`,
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
