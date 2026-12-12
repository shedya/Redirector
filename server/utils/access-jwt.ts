import type { H3Event } from 'h3'
import { createError, getCookie, getHeader, getRequestHost } from 'h3'
import { getWorkerEnv } from './cf-env'
import { D1ConfigStore } from './d1-store'

export type AccessConfigSource = 'env' | 'd1' | 'unconfigured'

export interface AccessIdentity {
  email: string
  sub: string
  aud: string[]
  iss: string
  exp: number
  bypass?: boolean
  configSource?: AccessConfigSource
  needsAccessSetup?: boolean
  detectedTeamDomain?: string
  detectedAud?: string
}

export interface EffectiveAccessConfig {
  teamDomain: string
  allowedAudiences: string[]
  source: AccessConfigSource
}

export interface AccessVerifyOptions {
  teamDomain: string
  allowedAudiences: string[]
  fetcher?: typeof fetch
  nowSeconds?: number
  clockSkewSeconds?: number
}

interface JwkEntry extends JsonWebKey {
  kid?: string
  kty?: string
  alg?: string
}

interface CachedJwks {
  keys: JwkEntry[]
  expiresAtMs: number
}

interface CachedD1AccessSettings {
  teamDomain: string
  allowedAudiences: string[]
  expiresAtMs: number
}

const JWKS_TTL_MS = 10 * 60 * 1000
const D1_ACCESS_SETTINGS_TTL_MS = 30 * 1000
const CF_ACCESS_ISSUER_REGEX = /^https:\/\/([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.cloudflareaccess\.com)$/i

const jwksCache = new Map<string, CachedJwks>()
const d1AccessSettingsCache = new WeakMap<object, CachedD1AccessSettings>()

export function clearJwksCache(): void {
  jwksCache.clear()
}

export function invalidateAccessSettingsCache(db?: object | null): void {
  if (db) {
    d1AccessSettingsCache.delete(db)
  }
}

export function normalizeTeamDomain(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/+$/, '')
}

function decodeBase64UrlToBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/')
    + '='.repeat((4 - (input.length % 4)) % 4)
  const binary = atob(padded)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

function decodeBase64UrlJson<T>(input: string): T {
  const bytes = decodeBase64UrlToBytes(input)
  const text = new TextDecoder().decode(bytes)
  return JSON.parse(text) as T
}

async function fetchJwks(teamDomain: string, fetcher: typeof fetch, forceRefresh = false): Promise<JwkEntry[]> {
  const nowMs = Date.now()
  if (!forceRefresh) {
    const cached = jwksCache.get(teamDomain)
    if (cached && cached.expiresAtMs > nowMs) {
      return cached.keys
    }
  }

  const certsUrl = `https://${teamDomain}/cdn-cgi/access/certs`
  const response = await fetcher(certsUrl, {
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) {
    throw new Error(`Failed to fetch Cloudflare Access JWKS (${response.status})`)
  }

  const body = await response.json() as { keys?: JwkEntry[] }
  const keys = Array.isArray(body.keys) ? body.keys : []
  if (keys.length === 0) {
    throw new Error('Cloudflare Access JWKS response contained no keys')
  }

  jwksCache.set(teamDomain, {
    keys,
    expiresAtMs: nowMs + JWKS_TTL_MS,
  })
  return keys
}

async function verifySignatureWithJwk(
  jwk: JwkEntry,
  signingInput: string,
  signatureBytes: Uint8Array,
): Promise<boolean> {
  const cryptoKey = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify'],
  )
  const data = new TextEncoder().encode(signingInput)
  return crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    signatureBytes as BufferSource,
    data,
  )
}

/**
 * Cryptographically verifies a Cloudflare Access JWT (`Cf-Access-Jwt-Assertion`) using Web Crypto RS256.
 * Checks algorithm, issuer, audience, expiration/nbf, and RS256 signature against Cloudflare Access JWKS.
 */
export async function verifyCloudflareAccessJwt(
  token: string,
  options: AccessVerifyOptions,
): Promise<AccessIdentity> {
  const parts = token.trim().split('.')
  if (parts.length !== 3) {
    throw new Error('Malformed JWT')
  }

  const [headerPart, payloadPart, signaturePart] = parts as [string, string, string]
  let header: { alg?: string, kid?: string }
  let payload: {
    iss?: string
    aud?: string | string[]
    exp?: number
    nbf?: number
    sub?: string
    email?: string
    common_name?: string
  }

  try {
    header = decodeBase64UrlJson(headerPart)
    payload = decodeBase64UrlJson(payloadPart)
  }
  catch {
    throw new Error('Invalid JWT encoding')
  }

  if (header.alg !== 'RS256') {
    throw new Error(`Unsupported JWT algorithm: ${String(header.alg)}`)
  }

  const teamDomain = normalizeTeamDomain(options.teamDomain)
  const expectedIssuer = `https://${teamDomain}`
  if (!payload.iss || payload.iss.replace(/\/+$/, '').toLowerCase() !== expectedIssuer) {
    throw new Error('JWT issuer mismatch')
  }

  const tokenAudiences = Array.isArray(payload.aud)
    ? payload.aud
    : typeof payload.aud === 'string'
      ? [payload.aud]
      : []

  const allowedSet = new Set(options.allowedAudiences.map(a => a.trim()).filter(Boolean))
  const audMatch = tokenAudiences.some(aud => allowedSet.has(aud))
  if (!audMatch) {
    throw new Error('JWT audience mismatch')
  }

  const nowSeconds = options.nowSeconds ?? Math.floor(Date.now() / 1000)
  const skew = options.clockSkewSeconds ?? 30

  if (typeof payload.exp !== 'number' || payload.exp + skew < nowSeconds) {
    throw new Error('JWT expired')
  }
  if (typeof payload.nbf === 'number' && payload.nbf - skew > nowSeconds) {
    throw new Error('JWT not yet valid')
  }

  const fetcher = options.fetcher ?? fetch
  const signingInput = `${headerPart}.${payloadPart}`
  const signatureBytes = decodeBase64UrlToBytes(signaturePart)

  let keys = await fetchJwks(teamDomain, fetcher, false)
  let matchingKey = header.kid ? keys.find(k => k.kid === header.kid) : undefined

  // Handle key rotation: refetch JWKS once if kid wasn't found in cache
  if (header.kid && !matchingKey) {
    keys = await fetchJwks(teamDomain, fetcher, true)
    matchingKey = keys.find(k => k.kid === header.kid)
  }

  const candidateKeys = matchingKey ? [matchingKey] : keys.filter(k => k.kty === 'RSA')
  if (candidateKeys.length === 0) {
    throw new Error('No matching JWKS public key found')
  }

  let verified = false
  for (const key of candidateKeys) {
    if (await verifySignatureWithJwk(key, signingInput, signatureBytes)) {
      verified = true
      break
    }
  }

  if (!verified) {
    throw new Error('JWT signature verification failed')
  }

  const email = payload.email || payload.common_name || payload.sub || 'authenticated-user'
  return {
    email,
    sub: payload.sub || email,
    aud: tokenAudiences,
    iss: payload.iss,
    exp: payload.exp,
  }
}

/**
 * Verifies a Cloudflare Access JWT during first-time setup before `teamDomain` & `aud`
 * are locked in D1 or env vars. Strictly pins issuer to `https://<team>.cloudflareaccess.com`
 * and still runs full RS256 JWKS verification against Cloudflare's certs endpoint.
 */
export async function verifyBootstrapCloudflareAccessJwt(
  token: string,
  options: { fetcher?: typeof fetch, nowSeconds?: number, clockSkewSeconds?: number } = {},
): Promise<AccessIdentity> {
  const parts = token.trim().split('.')
  if (parts.length !== 3) {
    throw new Error('Malformed JWT structure')
  }
  const payload = decodeBase64UrlJson<{
    iss?: string
    aud?: string | string[]
  }>(parts[1]!)

  const rawIss = typeof payload.iss === 'string' ? payload.iss.trim().replace(/\/+$/, '') : ''
  const issMatch = CF_ACCESS_ISSUER_REGEX.exec(rawIss)
  if (!issMatch?.[1]) {
    throw new Error('Bootstrap JWT issuer must be a valid *.cloudflareaccess.com domain')
  }

  const tokenAudiences = Array.isArray(payload.aud)
    ? payload.aud.map(a => a.trim()).filter(Boolean)
    : typeof payload.aud === 'string' && payload.aud.trim()
      ? [payload.aud.trim()]
      : []

  if (tokenAudiences.length === 0) {
    throw new Error('Bootstrap JWT is missing an audience (aud) claim')
  }

  const detectedTeamDomain = normalizeTeamDomain(issMatch[1])
  const verified = await verifyCloudflareAccessJwt(token, {
    teamDomain: detectedTeamDomain,
    allowedAudiences: tokenAudiences,
    fetcher: options.fetcher,
    nowSeconds: options.nowSeconds,
    clockSkewSeconds: options.clockSkewSeconds,
  })

  return {
    ...verified,
    configSource: 'unconfigured',
    needsAccessSetup: true,
    detectedTeamDomain,
    detectedAud: tokenAudiences[0],
  }
}

function isLocalhostHost(host: string): boolean {
  const hostname = host.toLowerCase().replace(/:\d+$/, '')
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]'
}

function parseAudList(raw?: string | null): string[] {
  if (!raw?.trim()) return []
  return raw.split(/[\n,]+/).map(s => s.trim()).filter(Boolean)
}

export async function resolveEffectiveAccessConfig(event: H3Event): Promise<EffectiveAccessConfig> {
  const env = getWorkerEnv(event)
  const envTeamDomain = normalizeTeamDomain(env.CF_ACCESS_TEAM_DOMAIN ?? '')
  const envAudiences = parseAudList(env.CF_ACCESS_AUD)

  // Priority 1: Explicit environment variables (also serves as emergency recovery override)
  if (envTeamDomain && envAudiences.length > 0) {
    return {
      teamDomain: envTeamDomain,
      allowedAudiences: envAudiences,
      source: 'env',
    }
  }

  // Priority 2: Admin Dashboard D1 `system_settings`
  if (env.DB) {
    const nowMs = Date.now()
    const cached = d1AccessSettingsCache.get(env.DB)
    if (cached && cached.expiresAtMs > nowMs) {
      if (cached.teamDomain && cached.allowedAudiences.length > 0) {
        return {
          teamDomain: cached.teamDomain,
          allowedAudiences: cached.allowedAudiences,
          source: 'd1',
        }
      }
      return { teamDomain: '', allowedAudiences: [], source: 'unconfigured' }
    }

    try {
      const store = new D1ConfigStore(env.DB)
      const settings = await store.getSystemSettings()
      const d1TeamDomain = normalizeTeamDomain(settings.cfAccessTeamDomain)
      const d1Audiences = parseAudList(settings.cfAccessAud)

      d1AccessSettingsCache.set(env.DB, {
        teamDomain: d1TeamDomain,
        allowedAudiences: d1Audiences,
        expiresAtMs: nowMs + D1_ACCESS_SETTINGS_TTL_MS,
      })

      if (d1TeamDomain && d1Audiences.length > 0) {
        return {
          teamDomain: d1TeamDomain,
          allowedAudiences: d1Audiences,
          source: 'd1',
        }
      }
    }
    catch {
      // Fail closed on non-localhost if D1 read fails
    }
  }

  return {
    teamDomain: '',
    allowedAudiences: [],
    source: 'unconfigured',
  }
}

export async function verifyAccessRequest(event: H3Event): Promise<AccessIdentity> {
  const env = getWorkerEnv(event)
  const host = getRequestHost(event, { xForwardedHost: false })
  const localhost = isLocalhostHost(host)

  const effectiveConfig = await resolveEffectiveAccessConfig(event)

  // Local-only dev mode: works out of the box on localhost when Zero Trust isn't configured yet,
  // or when AUTH_BYPASS_DEV=true is explicitly set. Strictly refused on non-localhost hostnames.
  if (localhost && (env.AUTH_BYPASS_DEV === 'true' || (effectiveConfig.source === 'unconfigured' && env.AUTH_BYPASS_DEV !== 'false'))) {
    return {
      email: env.AUTH_BYPASS_DEV_EMAIL?.trim() || 'dev@localhost',
      sub: 'local-dev',
      aud: ['local-dev'],
      iss: 'http://localhost',
      exp: Math.floor(Date.now() / 1000) + 3600,
      bypass: true,
      configSource: effectiveConfig.source,
      needsAccessSetup: effectiveConfig.source === 'unconfigured',
    }
  }

  const token = getHeader(event, 'cf-access-jwt-assertion') || getCookie(event, 'CF_Authorization')

  // First-time production bootstrap: if Zero Trust is not locked yet, accept ONLY a genuine
  // RS256-verified *.cloudflareaccess.com Access JWT so the admin can 1-click lock it in `/admin/settings`.
  if (effectiveConfig.source === 'unconfigured') {
    if (!token) {
      throw createError({
        statusCode: 401,
        statusMessage: '未检测到 Cloudflare Zero Trust Access 令牌。请先在 Cloudflare Zero Trust 为当前后台域名启用 Access 保护策略，刷新页面即可在后台「系统设置」一键绑定，无需填写环境变量。',
      })
    }

    try {
      return await verifyBootstrapCloudflareAccessJwt(token)
    }
    catch (err) {
      const message = err instanceof Error ? err.message : 'Invalid Cloudflare Access JWT'
      throw createError({
        statusCode: 401,
        statusMessage: `Unauthorized: ${message}`,
      })
    }
  }

  if (!token) {
    throw createError({
      statusCode: 401,
      statusMessage: 'Missing Cloudflare Access JWT assertion.',
    })
  }

  try {
    const verified = await verifyCloudflareAccessJwt(token, {
      teamDomain: effectiveConfig.teamDomain,
      allowedAudiences: effectiveConfig.allowedAudiences,
    })
    return {
      ...verified,
      configSource: effectiveConfig.source,
      needsAccessSetup: false,
    }
  }
  catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid Cloudflare Access JWT'
    throw createError({
      statusCode: 401,
      statusMessage: `Unauthorized: ${message}`,
    })
  }
}
