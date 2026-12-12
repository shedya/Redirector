import * as z from 'zod'
import {
  cardSlugSchema,
  domainSchema,
  optionalSafeUrlSchema,
  redirectStatusSchema,
  safeHttpUrlSchema,
} from './common'
import { redirectRuleSchema } from './route'
import { cardConfigSchema } from './card'

export const homeModeSchema = z.enum(['landing', 'redirect', 'card', 'blank', '404'])

export const notFoundModeSchema = z.enum(['blank', 'custom'])

export const domainCustomPagesSchema = z.object({
  landingTitle: z.string().trim().max(120).default(''),
  landingDescription: z.string().trim().max(400).default(''),
  notFoundMode: notFoundModeSchema.optional(),
  notFoundTitle: z.string().trim().max(120).default(''),
  notFoundDescription: z.string().trim().max(400).default(''),
  notFoundShowHomeLink: z.boolean().default(true),
}).transform(val => ({
  ...val,
  notFoundMode: val.notFoundMode ?? ((val.notFoundTitle || val.notFoundDescription) ? 'custom' : 'blank'),
}))

export type NotFoundMode = z.infer<typeof notFoundModeSchema>
export type DomainCustomPages = z.infer<typeof domainCustomPagesSchema>

export function createDefaultDomainCustomPages(): DomainCustomPages {
  return {
    landingTitle: '',
    landingDescription: '',
    notFoundMode: 'blank',
    notFoundTitle: '',
    notFoundDescription: '',
    notFoundShowHomeLink: true,
  }
}

/**
 * Generates a valid Cloudflare Worker script name from a domain hostname
 * (e.g. `btw.cx` -> `redirector-btw-cx`).
 */
export function defaultWorkerNameForDomain(domain: string): string {
  const slug = domain
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  const candidate = `redirector-${slug || 'site'}`.slice(0, 63).replace(/-+$/g, '')
  return candidate || 'redirector-site'
}

export const DEFAULT_POSTHOG_API_HOST = 'https://us.i.posthog.com'
export const DEFAULT_UMAMI_SCRIPT_URL = 'https://cloud.umami.is/script.js'
export const DEFAULT_PLAUSIBLE_SCRIPT_URL = 'https://plausible.io/js/script.js'
export const GA4_MEASUREMENT_ID_REGEX = /^G-[A-Za-z0-9]+$/

export const domainAnalyticsSchema = z.object({
  cloudflare: z.object({
    token: z.string().trim().max(128).default(''),
  }).default(() => ({ token: '' })),
  posthog: z.object({
    apiKey: z.string().trim().max(256).default(''),
    apiHost: z
      .string()
      .trim()
      .max(256)
      .default(DEFAULT_POSTHOG_API_HOST)
      .transform(v => v.replace(/\/+$/, '')),
  }).default(() => ({ apiKey: '', apiHost: DEFAULT_POSTHOG_API_HOST })),
  umami: z.object({
    websiteId: z.string().trim().max(128).default(''),
    scriptUrl: z.string().trim().max(512).default(DEFAULT_UMAMI_SCRIPT_URL),
  }).default(() => ({ websiteId: '', scriptUrl: DEFAULT_UMAMI_SCRIPT_URL })),
  plausible: z.object({
    domain: z.string().trim().max(253).default(''),
    scriptUrl: z.string().trim().max(512).default(DEFAULT_PLAUSIBLE_SCRIPT_URL),
  }).default(() => ({ domain: '', scriptUrl: DEFAULT_PLAUSIBLE_SCRIPT_URL })),
  ga4: z.object({
    measurementId: z.string().trim().max(64).default(''),
  }).default(() => ({ measurementId: '' })),
  customBeacon: z.object({
    endpointUrl: z.string().trim().max(512).default(''),
  }).default(() => ({ endpointUrl: '' })),
}).superRefine((val, ctx) => {
  if (val.posthog.apiKey && !safeHttpUrlSchema.safeParse(val.posthog.apiHost).success) {
    ctx.addIssue({
      code: 'custom',
      path: ['posthog', 'apiHost'],
      message: 'PostHog API Host 必须是合法的 http:// 或 https:// URL',
    })
  }
  if (val.umami.websiteId && !safeHttpUrlSchema.safeParse(val.umami.scriptUrl).success) {
    ctx.addIssue({
      code: 'custom',
      path: ['umami', 'scriptUrl'],
      message: 'Umami Script URL 必须是合法的 http:// 或 https:// URL',
    })
  }
  if (val.plausible.domain && !safeHttpUrlSchema.safeParse(val.plausible.scriptUrl).success) {
    ctx.addIssue({
      code: 'custom',
      path: ['plausible', 'scriptUrl'],
      message: 'Plausible Script URL 必须是合法的 http:// 或 https:// URL',
    })
  }
  if (val.ga4.measurementId && !GA4_MEASUREMENT_ID_REGEX.test(val.ga4.measurementId)) {
    ctx.addIssue({
      code: 'custom',
      path: ['ga4', 'measurementId'],
      message: 'GA4 Measurement ID 格式须为 G-XXXXXXXXXX',
    })
  }
  if (val.customBeacon.endpointUrl && !safeHttpUrlSchema.safeParse(val.customBeacon.endpointUrl).success) {
    ctx.addIssue({
      code: 'custom',
      path: ['customBeacon', 'endpointUrl'],
      message: 'Custom Beacon Endpoint URL 必须是合法的 http:// 或 https:// URL',
    })
  }
})

export type DomainAnalytics = z.infer<typeof domainAnalyticsSchema>

export function createDefaultDomainAnalyticsValue(cloudflareToken = ''): DomainAnalytics {
  return {
    cloudflare: { token: cloudflareToken.trim() },
    posthog: { apiKey: '', apiHost: DEFAULT_POSTHOG_API_HOST },
    umami: { websiteId: '', scriptUrl: DEFAULT_UMAMI_SCRIPT_URL },
    plausible: { domain: '', scriptUrl: DEFAULT_PLAUSIBLE_SCRIPT_URL },
    ga4: { measurementId: '' },
    customBeacon: { endpointUrl: '' },
  }
}

const createEmptyDomainAnalytics = createDefaultDomainAnalyticsValue

export const domainConfigInputSchema = z.object({
  domain: domainSchema,
  displayName: z.string().trim().min(1, '请填写站点名称').max(80),
  workerName: z.string().trim().max(64).optional().default(''),
  cfAccountId: z
    .string()
    .trim()
    .max(64)
    .optional()
    .default('')
    .refine(v => v === '' || /^[a-f0-9-]{8,64}$/i.test(v), {
      message: 'Cloudflare Account ID 格式不合法',
    }),
  // Private deploy hook URL: undefined means keep existing on update; empty string clears it
  deployHookUrl: z
    .string()
    .trim()
    .optional()
    .refine((val) => {
      if (val === undefined || val === '') return true
      return safeHttpUrlSchema.safeParse(val).success
    }, {
      message: 'Deploy Hook 必须是合法的 https:// URL',
    }),
  webAnalyticsToken: z.string().trim().max(128).optional().default(''),
  analytics: domainAnalyticsSchema.optional(),
  defaultRedirectStatus: redirectStatusSchema.default(302),
  homeMode: homeModeSchema.default('landing'),
  homeRedirectUrl: optionalSafeUrlSchema,
  homeCardSlug: z
    .string()
    .trim()
    .refine(v => v === '' || cardSlugSchema.safeParse(v).success, {
      message: '首页卡片 Slug 格式不合法',
    })
    .transform(v => (v === '' ? undefined : v))
    .optional(),
  customPages: domainCustomPagesSchema.optional(),
  cacheMaxAgeSeconds: z.number().int().min(0).max(86400).default(60),
})

export const domainConfigRecordSchema = domainConfigInputSchema.extend({
  deployHookUrl: z.string().trim().optional().default(''),
  analytics: domainAnalyticsSchema.default(() => createEmptyDomainAnalytics()),
  customPages: domainCustomPagesSchema.default(() => createDefaultDomainCustomPages()),
  createdAt: z.string(),
  updatedAt: z.string(),
})

export const domainsRegistryFileSchema = z.object({
  version: z.literal(1).default(1),
  updatedAt: z.string(),
  domains: z.array(domainConfigRecordSchema),
})

export const publicDomainConfigSchema = domainConfigRecordSchema
  .omit({ deployHookUrl: true })
  .extend({
    hasDeployHook: z.boolean(),
    deployHookPreview: z.string().optional(),
  })

export const domainMetaSchema = z.object({
  domain: domainSchema,
  revision: z.number().int().min(0).default(0),
  lastModifiedAt: z.string().nullable().default(null),
  lastModifiedBy: z.string().nullable().default(null),
  lastPublishedRevision: z.number().int().min(0).default(0),
  lastPublishedAt: z.string().nullable().default(null),
  lastPublishedBy: z.string().nullable().default(null),
  lastPublishStatus: z.enum(['idle', 'triggered', 'failed']).default('idle'),
  lastPublishMessage: z.string().nullable().optional().default(null),
  routeCount: z.number().int().min(0).default(0),
  cardCount: z.number().int().min(0).default(0),
})

export const buildSnapshotSchema = z.object({
  generatedAt: z.string(),
  source: z.enum(['d1', 'seed', 'empty']),
  domain: z.string(),
  domainConfig: publicDomainConfigSchema,
  routes: z.array(redirectRuleSchema),
  cards: z.array(cardConfigSchema),
}).transform((snapshot) => {
  const cfToken = snapshot.domainConfig.analytics.cloudflare.token.trim()
    || snapshot.domainConfig.webAnalyticsToken.trim()
    || ''
  return {
    ...snapshot,
    domainConfig: {
      ...snapshot.domainConfig,
      webAnalyticsToken: cfToken,
      analytics: {
        ...snapshot.domainConfig.analytics,
        cloudflare: { token: cfToken },
      },
    },
  }
})

export type HomeMode = z.infer<typeof homeModeSchema>
export type DomainConfigInput = z.infer<typeof domainConfigInputSchema>
export type DomainConfigRecord = z.infer<typeof domainConfigRecordSchema>
export type DomainsRegistryFile = z.infer<typeof domainsRegistryFileSchema>
export type PublicDomainConfig = z.infer<typeof publicDomainConfigSchema>
export type DomainMeta = z.infer<typeof domainMetaSchema>
export type BuildSnapshot = z.infer<typeof buildSnapshotSchema>

export function maskDeployHookUrl(url?: string): { hasDeployHook: boolean, deployHookPreview?: string } {
  const trimmed = url?.trim()
  if (!trimmed) {
    return { hasDeployHook: false }
  }
  try {
    const parsed = new URL(trimmed)
    const suffix = parsed.pathname.slice(-6)
    return {
      hasDeployHook: true,
      deployHookPreview: `${parsed.origin}/...${suffix}`,
    }
  }
  catch {
    return {
      hasDeployHook: true,
      deployHookPreview: '***',
    }
  }
}

export function toPublicDomainConfig(record: DomainConfigRecord, hasEnvFallbackHook = false): PublicDomainConfig {
  const { deployHookUrl, ...rest } = record
  const cfToken = record.analytics?.cloudflare?.token?.trim() || record.webAnalyticsToken?.trim() || ''
  const syncedAnalytics: DomainAnalytics = {
    ...(record.analytics ?? createEmptyDomainAnalytics(cfToken)),
    cloudflare: { token: cfToken },
  }
  const syncedRest = {
    ...rest,
    webAnalyticsToken: cfToken,
    analytics: syncedAnalytics,
  }
  const masked = maskDeployHookUrl(deployHookUrl)
  if (!masked.hasDeployHook && hasEnvFallbackHook) {
    return {
      ...syncedRest,
      hasDeployHook: true,
      deployHookPreview: 'env:DEPLOY_HOOKS_JSON',
    }
  }
  return {
    ...syncedRest,
    ...masked,
  }
}
