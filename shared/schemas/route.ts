import * as z from 'zod'
import {
  domainSchema,
  isTrackableStaticSource,
  normalizeRouteSource,
  redirectStatusSchema,
  validateRedirectSourcePattern,
  validateRedirectTarget,
} from './common'

export const routeSourceSchema = z
  .string()
  .transform(normalizeRouteSource)
  .superRefine((val, ctx) => {
    const err = validateRedirectSourcePattern(val)
    if (err) {
      ctx.addIssue({ code: 'custom', message: err })
    }
  })

export const routeTargetSchema = z
  .string()
  .trim()
  .superRefine((val, ctx) => {
    const err = validateRedirectTarget(val)
    if (err) {
      ctx.addIssue({ code: 'custom', message: err })
    }
  })

const redirectRuleBaseObject = z.object({
  id: z.string().trim().min(1).max(64).optional(),
  source: routeSourceSchema,
  target: routeTargetSchema,
  status: redirectStatusSchema.default(302),
  enabled: z.boolean().default(true),
  trackClicks: z.boolean().default(false),
  note: z.string().trim().max(200).optional().default(''),
  tags: z.array(z.string().trim().min(1).max(32)).max(10).default([]),
  expiresAt: z
    .string()
    .trim()
    .nullable()
    .optional()
    .transform(val => (!val ? null : val))
    .refine(val => val === null || !Number.isNaN(Date.parse(val)), {
      message: '过期时间必须是合法的 ISO 时间格式',
    }),
})

export const redirectRuleInputSchema = redirectRuleBaseObject.superRefine((val, ctx) => {
  if (val.trackClicks && !isTrackableStaticSource(val.source)) {
    ctx.addIssue({
      code: 'custom',
      path: ['trackClicks'],
      message: '仅常规静态短链路径支持开启浏览器统计页（根路径、动态通配、.html 与 /index 路径不支持）',
    })
  }
})

export const redirectRuleSchema = redirectRuleBaseObject.extend({
  id: z.string().trim().min(1).max(64),
  createdAt: z.string(),
  updatedAt: z.string(),
})

export const domainRoutesFileSchema = z.object({
  version: z.literal(1).default(1),
  domain: domainSchema,
  updatedAt: z.string(),
  routes: z.array(redirectRuleSchema),
})

export const saveRoutesPayloadSchema = z.object({
  routes: z.array(redirectRuleInputSchema),
  etag: z.string().nullable().optional(),
})

export type RedirectRuleInput = z.input<typeof redirectRuleInputSchema>
export type RedirectRule = z.infer<typeof redirectRuleSchema>
export type DomainRoutesFile = z.infer<typeof domainRoutesFileSchema>
export type SaveRoutesPayload = z.infer<typeof saveRoutesPayloadSchema>
