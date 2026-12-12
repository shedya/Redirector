import * as z from 'zod'
import {
  CARD_SOCIAL_PLATFORMS,
  validateCardJsonSpec,
  type CardJsonSpec,
} from '../json-render/card-catalog'
import {
  cardSlugSchema,
  optionalSafeUrlSchema,
  validateRedirectTarget,
} from './common'

export const cardThemePresetSchema = z.enum([
  'minimal',
  'glass',
  'midnight',
  'sunset',
  'forest',
  'ocean',
])

export const cardButtonStyleSchema = z.enum(['rounded', 'pill', 'sharp'])
export const cardLayoutSchema = z.enum(['centered', 'compact'])
export const cardRenderModeSchema = z.enum(['standard', 'json-render'])

export const socialPlatformSchema = z.enum(CARD_SOCIAL_PLATFORMS)

export const cardJsonSpecSchema = z
  .unknown()
  .transform((val, ctx): CardJsonSpec => {
    const result = validateCardJsonSpec(val)
    if (!result.valid || !result.spec) {
      for (const issue of result.issues.slice(0, 5)) {
        ctx.addIssue({
          code: 'custom',
          message: issue.path ? `${issue.path}: ${issue.message}` : issue.message,
        })
      }
      return z.NEVER
    }
    return result.spec
  })

export const cardSocialItemSchema = z.object({
  platform: socialPlatformSchema,
  url: z
    .string()
    .trim()
    .min(1, '社交链接不能为空')
    .refine((val) => {
      if (val.startsWith('mailto:')) return val.length > 7 && !/\s/.test(val)
      return validateRedirectTarget(val) === null
    }, {
      message: '请输入合法的链接（https:// 或 mailto:）',
    }),
  label: z.string().trim().max(40).optional(),
})

export const cardLinkItemSchema = z.object({
  id: z.string().trim().min(1).max(64),
  title: z.string().trim().min(1, '链接标题不能为空').max(80),
  subtitle: z.string().trim().max(140).optional().default(''),
  url: z
    .string()
    .trim()
    .min(1, '目标链接不能为空')
    .superRefine((val, ctx) => {
      if (val.startsWith('mailto:')) {
        if (val.length <= 7 || /\s/.test(val)) {
          ctx.addIssue({ code: 'custom', message: '请输入合法的 mailto: 地址' })
        }
        return
      }
      const err = validateRedirectTarget(val)
      if (err) ctx.addIssue({ code: 'custom', message: err })
    }),
  icon: z.string().trim().max(64).optional().default('i-lucide-arrow-up-right'),
  badge: z.string().trim().max(24).optional().default(''),
  highlight: z.boolean().default(false),
  enabled: z.boolean().default(true),
})

export const cardThemeSchema = z.object({
  preset: cardThemePresetSchema.default('minimal'),
  accentColor: z
    .string()
    .trim()
    .refine(v => v === '' || /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(v), {
      message: '主题色需为十六进制颜色值，如 #6366f1',
    })
    .transform(v => (v === '' ? undefined : v))
    .optional(),
  buttonStyle: cardButtonStyleSchema.default('rounded'),
  layout: cardLayoutSchema.default('centered'),
})

export const cardSeoSchema = z.object({
  metaTitle: z.string().trim().max(80).optional().default(''),
  metaDescription: z.string().trim().max(200).optional().default(''),
  ogImage: optionalSafeUrlSchema,
  noindex: z.boolean().default(false),
})

export const cardAnalyticsSchema = z.object({
  enableWebAnalytics: z.boolean().default(true),
})

export const cardBaseObjectSchema = z.object({
  slug: cardSlugSchema,
  enabled: z.boolean().default(true),
  renderMode: cardRenderModeSchema.default('standard'),
  title: z.string().trim().min(1, '卡片标题不能为空').max(80),
  subtitle: z.string().trim().max(120).optional().default(''),
  bio: z.string().trim().max(400).optional().default(''),
  avatarUrl: optionalSafeUrlSchema,
  badge: z.string().trim().max(32).optional().default(''),
  theme: cardThemeSchema.default({
    preset: 'minimal',
    buttonStyle: 'rounded',
    layout: 'centered',
  }),
  socials: z.array(cardSocialItemSchema).max(12).default([]),
  links: z.array(cardLinkItemSchema).max(50).default([]),
  jsonSpec: cardJsonSpecSchema.optional(),
  seo: cardSeoSchema.default({
    metaTitle: '',
    metaDescription: '',
    noindex: false,
  }),
  analytics: cardAnalyticsSchema.default({
    enableWebAnalytics: true,
  }),
  footerText: z.string().trim().max(120).optional().default(''),
})

export function refineCardRenderMode(
  val: { renderMode: CardRenderMode, jsonSpec?: CardJsonSpec },
  ctx: z.RefinementCtx,
) {
  if (val.renderMode === 'json-render' && !val.jsonSpec) {
    ctx.addIssue({
      code: 'custom',
      path: ['jsonSpec'],
      message: 'json-render 自由布局模式下必须提供合法的 jsonSpec',
    })
  }
}

export const cardInputSchema = cardBaseObjectSchema.superRefine(refineCardRenderMode)

export const cardConfigSchema = cardBaseObjectSchema.extend({
  version: z.literal(1).default(1),
  createdAt: z.string(),
  updatedAt: z.string(),
})

export type CardThemePreset = z.infer<typeof cardThemePresetSchema>
export type CardButtonStyle = z.infer<typeof cardButtonStyleSchema>
export type CardRenderMode = z.infer<typeof cardRenderModeSchema>
export type SocialPlatform = z.infer<typeof socialPlatformSchema>
export type CardSocialItem = z.infer<typeof cardSocialItemSchema>
export type CardLinkItem = z.infer<typeof cardLinkItemSchema>
export type CardInputRaw = z.input<typeof cardInputSchema>
export type CardInput = z.infer<typeof cardInputSchema>
export type CardConfig = z.infer<typeof cardConfigSchema>

