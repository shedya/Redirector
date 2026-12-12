import * as z from 'zod'
import {
  domainSchema,
  normalizeDomain,
  redirectStatusSchema,
} from './common'
import {
  createDefaultDomainAnalyticsValue,
  domainAnalyticsSchema,
} from './domain'

const CF_HEX_ID_REGEX = /^[a-f0-9-]{8,64}$/i
const D1_DB_NAME_REGEX = /^[a-z0-9][a-z0-9_-]{0,62}$/i

export function normalizeAccessTeamDomain(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) return ''
  return normalizeDomain(trimmed)
}

export function normalizeAccessAudList(raw: string): string {
  return raw
    .split(/[\n,]+/)
    .map(item => item.trim())
    .filter(Boolean)
    .join(', ')
}

const systemSettingsBaseSchema = z.object({
  cfAccessTeamDomain: z
    .string()
    .trim()
    .max(253)
    .optional()
    .default('')
    .transform(normalizeAccessTeamDomain),
  cfAccessAud: z
    .string()
    .trim()
    .max(2000)
    .optional()
    .default('')
    .transform(normalizeAccessAudList),
  defaultRedirectStatus: redirectStatusSchema.default(302),
  defaultCacheMaxAgeSeconds: z.number().int().min(0).max(86400).default(60),
  defaultAnalytics: domainAnalyticsSchema.default(createDefaultDomainAnalyticsValue),
  cfAccountId: z.string().trim().max(64).optional().default(''),
  cfD1DatabaseId: z.string().trim().max(64).optional().default(''),
  d1DatabaseName: z.string().trim().max(64).optional().default('redirector-db'),
  // Private Cloudflare API Token for 1-click Assets Direct Upload: undefined keeps existing, '' clears
  cfDeployApiToken: z.string().trim().max(256).optional(),
  // Remote Streamable HTTP MCP Server (/api/mcp) switch
  mcpEnabled: z.boolean().default(true),
})

export const systemSettingsInputSchema = systemSettingsBaseSchema.superRefine((val, ctx) => {
  if (val.cfAccessTeamDomain && !domainSchema.safeParse(val.cfAccessTeamDomain).success) {
    ctx.addIssue({
      code: 'custom',
      path: ['cfAccessTeamDomain'],
      message: 'Zero Trust Team Domain 格式不合法（例如 my-team.cloudflareaccess.com）',
    })
  }
  if ((val.cfAccessTeamDomain && !val.cfAccessAud) || (!val.cfAccessTeamDomain && val.cfAccessAud)) {
    ctx.addIssue({
      code: 'custom',
      path: [val.cfAccessTeamDomain ? 'cfAccessAud' : 'cfAccessTeamDomain'],
      message: 'Zero Trust Team Domain 与 Application AUD Tag 需同时填写，或同时留空',
    })
  }
  if (val.cfAccountId && !CF_HEX_ID_REGEX.test(val.cfAccountId)) {
    ctx.addIssue({
      code: 'custom',
      path: ['cfAccountId'],
      message: 'Cloudflare Account ID 格式不合法',
    })
  }
  if (val.cfD1DatabaseId && !CF_HEX_ID_REGEX.test(val.cfD1DatabaseId)) {
    ctx.addIssue({
      code: 'custom',
      path: ['cfD1DatabaseId'],
      message: 'Cloudflare D1 Database ID 格式不合法',
    })
  }
  if (val.d1DatabaseName && !D1_DB_NAME_REGEX.test(val.d1DatabaseName)) {
    ctx.addIssue({
      code: 'custom',
      path: ['d1DatabaseName'],
      message: 'D1 数据库名称仅支持字母、数字、短横线和下划线',
    })
  }
})

export const systemSettingsRecordSchema = systemSettingsBaseSchema.extend({
  cfDeployApiToken: z.string().trim().max(256).optional().default(''),
  mcpTokenHash: z.string().trim().max(128).optional().default(''),
  mcpTokenPreview: z.string().trim().max(64).optional().default(''),
  updatedAt: z.string().nullable().default(null),
  updatedBy: z.string().nullable().default(null),
})

export const publicSystemSettingsSchema = systemSettingsRecordSchema
  .omit({ cfDeployApiToken: true, mcpTokenHash: true })
  .extend({
    hasCfDeployApiToken: z.boolean(),
    cfDeployApiTokenPreview: z.string().optional(),
    hasMcpToken: z.boolean(),
    mcpTokenPreview: z.string().optional(),
  })

export type SystemSettingsInput = z.input<typeof systemSettingsInputSchema>
export type SystemSettings = z.infer<typeof systemSettingsInputSchema>
export type SystemSettingsRecord = z.infer<typeof systemSettingsRecordSchema>
export type PublicSystemSettings = z.infer<typeof publicSystemSettingsSchema>

export function maskSecretToken(token?: string): { hasToken: boolean, preview?: string } {
  const trimmed = token?.trim() || ''
  if (!trimmed) return { hasToken: false }
  if (trimmed.length <= 8) return { hasToken: true, preview: '****' }
  return {
    hasToken: true,
    preview: `${trimmed.slice(0, 4)}...${trimmed.slice(-4)}`,
  }
}

export function toPublicSystemSettings(
  record: SystemSettingsRecord,
  options: boolean | { hasEnvDeployToken?: boolean, hasEnvMcpToken?: boolean } = false,
): PublicSystemSettings {
  const hasEnvDeployToken = typeof options === 'boolean' ? options : Boolean(options.hasEnvDeployToken)
  const hasEnvMcpToken = typeof options === 'boolean' ? false : Boolean(options.hasEnvMcpToken)

  const { cfDeployApiToken, mcpTokenHash, mcpTokenPreview, ...rest } = record
  const masked = maskSecretToken(cfDeployApiToken)

  const deployFields = (!masked.hasToken && hasEnvDeployToken)
    ? {
        hasCfDeployApiToken: true,
        cfDeployApiTokenPreview: 'env:CF_DEPLOY_API_TOKEN',
      }
    : {
        hasCfDeployApiToken: masked.hasToken,
        cfDeployApiTokenPreview: masked.preview,
      }

  const hasD1Mcp = Boolean(mcpTokenHash?.trim())
  const mcpFields = hasD1Mcp
    ? {
        hasMcpToken: true,
        mcpTokenPreview: mcpTokenPreview?.trim() || 'rdr_****',
      }
    : hasEnvMcpToken
      ? {
          hasMcpToken: true,
          mcpTokenPreview: 'env:MCP_API_TOKEN',
        }
      : {
          hasMcpToken: false,
          mcpTokenPreview: undefined,
        }

  return {
    ...rest,
    ...deployFields,
    ...mcpFields,
  }
}

export function createDefaultSystemSettings(): SystemSettingsRecord {
  return systemSettingsRecordSchema.parse({})
}

export function parseSystemSettingsJson(
  rawJson?: string | null,
  meta?: { updatedAt?: string | null, updatedBy?: string | null },
): SystemSettingsRecord {
  if (!rawJson?.trim()) {
    return systemSettingsRecordSchema.parse({
      updatedAt: meta?.updatedAt ?? null,
      updatedBy: meta?.updatedBy ?? null,
    })
  }
  try {
    const parsed = JSON.parse(rawJson) as Record<string, unknown>
    return systemSettingsRecordSchema.parse({
      ...parsed,
      updatedAt: meta?.updatedAt ?? (typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null),
      updatedBy: meta?.updatedBy ?? (typeof parsed.updatedBy === 'string' ? parsed.updatedBy : null),
    })
  }
  catch {
    return createDefaultSystemSettings()
  }
}
