import type { H3Event } from 'h3'
import { createError } from 'h3'
import { normalizeDomain } from '../../shared/schemas/common'

export interface D1ResultMinimal<T = Record<string, unknown>> {
  results: T[]
  success: boolean
  meta?: Record<string, unknown>
}

export interface D1PreparedStatementLike {
  bind(...values: unknown[]): D1PreparedStatementLike
  first<T = Record<string, unknown>>(): Promise<T | null>
  all<T = Record<string, unknown>>(): Promise<D1ResultMinimal<T>>
  run(): Promise<D1ResultMinimal>
}

export interface D1DatabaseLike {
  prepare(query: string): D1PreparedStatementLike
  batch<T = Record<string, unknown>>(statements: D1PreparedStatementLike[]): Promise<D1ResultMinimal<T>[]>
}

export interface WorkerBindingsEnv {
  DB?: D1DatabaseLike
  SITE_DOMAIN?: string
  ENABLE_ADMIN?: string
  CF_ACCESS_TEAM_DOMAIN?: string
  CF_ACCESS_AUD?: string
  AUTH_BYPASS_DEV?: string
  AUTH_BYPASS_DEV_EMAIL?: string
  DEPLOY_HOOKS_JSON?: string
  CF_DEPLOY_API_TOKEN?: string
  CF_ACCOUNT_ID?: string
  MCP_API_TOKEN?: string
}

export function getWorkerEnv(event: H3Event): WorkerBindingsEnv {
  const cfEnv = (event.context as { cloudflare?: { env?: WorkerBindingsEnv } }).cloudflare?.env
  const procEnv = typeof process !== 'undefined' ? process.env : undefined

  return {
    DB: cfEnv?.DB,
    SITE_DOMAIN: cfEnv?.SITE_DOMAIN ?? procEnv?.SITE_DOMAIN,
    ENABLE_ADMIN: cfEnv?.ENABLE_ADMIN ?? procEnv?.ENABLE_ADMIN,
    CF_ACCESS_TEAM_DOMAIN: cfEnv?.CF_ACCESS_TEAM_DOMAIN ?? procEnv?.CF_ACCESS_TEAM_DOMAIN,
    CF_ACCESS_AUD: cfEnv?.CF_ACCESS_AUD ?? procEnv?.CF_ACCESS_AUD,
    AUTH_BYPASS_DEV: cfEnv?.AUTH_BYPASS_DEV ?? procEnv?.AUTH_BYPASS_DEV,
    AUTH_BYPASS_DEV_EMAIL: cfEnv?.AUTH_BYPASS_DEV_EMAIL ?? procEnv?.AUTH_BYPASS_DEV_EMAIL,
    DEPLOY_HOOKS_JSON: cfEnv?.DEPLOY_HOOKS_JSON ?? procEnv?.DEPLOY_HOOKS_JSON,
    CF_DEPLOY_API_TOKEN: cfEnv?.CF_DEPLOY_API_TOKEN ?? procEnv?.CF_DEPLOY_API_TOKEN ?? procEnv?.CLOUDFLARE_API_TOKEN,
    CF_ACCOUNT_ID: cfEnv?.CF_ACCOUNT_ID ?? procEnv?.CF_ACCOUNT_ID ?? procEnv?.CLOUDFLARE_ACCOUNT_ID,
    MCP_API_TOKEN: cfEnv?.MCP_API_TOKEN ?? procEnv?.MCP_API_TOKEN,
  }
}

export function requireD1Database(event: H3Event): D1DatabaseLike {
  const env = getWorkerEnv(event)
  if (!env.DB) {
    throw createError({
      statusCode: 503,
      statusMessage: 'Service Unavailable',
      message: 'Cloudflare D1 DB binding is not configured on this Worker.',
    })
  }
  return env.DB
}

export function isAdminEnabled(event: H3Event): boolean {
  const env = getWorkerEnv(event)
  return env.ENABLE_ADMIN !== 'false'
}

export function parseDeployHooksEnvMap(raw?: string): Record<string, string> {
  if (!raw?.trim()) return {}
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>
    const result: Record<string, string> = {}
    for (const [key, val] of Object.entries(parsed)) {
      if (typeof val === 'string' && val.trim()) {
        result[normalizeDomain(key)] = val.trim()
      }
    }
    return result
  }
  catch {
    return {}
  }
}
