import * as z from 'zod'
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

export const socialPlatformSchema = z.enum([
  'github',
  'x',
  'youtube',
  'bilibili',
  'telegram',
  'discord',
  'instagram',
  'tiktok',
  'linkedin',
  'email',
  'website',
  'wechat',
])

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

export const cardInputSchema = z.object({
  slug: cardSlugSchema,
  enabled: z.boolean().default(true),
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

export const cardConfigSchema = cardInputSchema.extend({
  version: z.literal(1).default(1),
  createdAt: z.string(),
  updatedAt: z.string(),
})

export type CardThemePreset = z.infer<typeof cardThemePresetSchema>
export type CardButtonStyle = z.infer<typeof cardButtonStyleSchema>
export type SocialPlatform = z.infer<typeof socialPlatformSchema>
export type CardSocialItem = z.infer<typeof cardSocialItemSchema>
export type CardLinkItem = z.infer<typeof cardLinkItemSchema>
export type CardInput = z.infer<typeof cardInputSchema>
export type CardConfig = z.infer<typeof cardConfigSchema>
