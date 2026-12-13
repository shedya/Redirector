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
import { PUBLIC_LOCALES, type PublicLocale } from '../utils/i18n'

export const cardThemePresetSchema = z.enum([
  'minimal',
  'glass',
  'midnight',
  'sunset',
  'forest',
  'ocean',
])

export const cardButtonStyleSchema = z.enum(['rounded', 'pill', 'sharp'])
export const cardLayoutSchema = z.enum(['centered', 'compact', 'smartlink'])
export const cardRenderModeSchema = z.enum(['standard', 'json-render'])
export const cardBackgroundTypeSchema = z.enum(['preset', 'solid', 'gradient', 'image', 'cover-blur'])
export const cardBackgroundPatternSchema = z.enum(['none', 'dots', 'grid', 'mesh'])
export const cardSurfaceStyleSchema = z.enum(['default', 'solid', 'glass', 'outline', 'frameless'])
export const cardMaxWidthSchema = z.enum(['sm', 'md', 'lg', 'xl'])
export const cardRadiusSchema = z.enum(['sm', 'md', 'lg', 'xl'])
export const cardShadowSchema = z.enum(['none', 'sm', 'md', 'lg'])
export const cardBannerHeightSchema = z.enum(['sm', 'md', 'lg'])
export const cardAvatarShapeSchema = z.enum(['circle', 'rounded', 'square'])
export const cardFontFamilySchema = z.enum(['sans', 'serif', 'mono'])
export const cardTextAlignSchema = z.enum(['center', 'left'])
export const cardButtonHoverSchema = z.enum(['lift', 'scale', 'glow', 'none'])

export const socialPlatformSchema = z.enum(CARD_SOCIAL_PLATFORMS)

const optionalHexColorSchema = z
  .string()
  .trim()
  .refine(v => v === '' || /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(v), {
    message: '颜色值需为十六进制格式，如 #6366f1',
  })
  .transform(v => (v === '' ? undefined : v))
  .optional()

const optionalSafeGradientSchema = z
  .string()
  .trim()
  .max(300, '渐变 CSS 最长 300 字符')
  .refine((v) => {
    if (!v) return true
    if (/[;{}<>]|url\s*\(/i.test(v)) return false
    return /^(?:linear|radial|conic)-gradient\(.+\)$/i.test(v)
  }, {
    message: '仅支持合法的 linear-gradient / radial-gradient / conic-gradient 表达式',
  })
  .transform(v => (v === '' ? undefined : v))
  .optional()

const optionalSafeAssetImageUrlSchema = z
  .string()
  .trim()
  .max(2048)
  .refine((val) => {
    if (!val) return true
    if (val.startsWith('/')) {
      return !val.startsWith('//') && !/\s/.test(val)
    }
    try {
      const parsed = new URL(val)
      return parsed.protocol === 'https:' || parsed.protocol === 'http:'
    }
    catch {
      return false
    }
  }, {
    message: '资源地址仅支持 https://、http:// 或站内路径',
  })
  .transform(v => (v === '' ? undefined : v))
  .optional()

export function sanitizeCardCustomCss(raw?: string): string {
  if (!raw?.trim()) return ''
  return raw
    .replace(/<\/style/gi, '')
    .replace(/@import\b[^;]*;?/gi, '')
    .trim()
}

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
  brandLogo: z.string().trim().max(48).optional().default(''),
  logoUrl: optionalSafeAssetImageUrlSchema,
  actionText: z.string().trim().max(32).optional().default(''),
  badge: z.string().trim().max(24).optional().default(''),
  highlight: z.boolean().default(false),
  enabled: z.boolean().default(true),
})

export const cardAudioPreviewSchema = z.object({
  url: optionalSafeAssetImageUrlSchema,
  title: z.string().trim().max(80).optional().default(''),
  artist: z.string().trim().max(80).optional().default(''),
})

export const cardThemeSchema = z.object({
  preset: cardThemePresetSchema.default('minimal'),
  accentColor: optionalHexColorSchema,
  buttonStyle: cardButtonStyleSchema.default('rounded'),
  layout: cardLayoutSchema.default('centered'),
  // Background customization
  backgroundType: cardBackgroundTypeSchema.optional().default('preset'),
  backgroundColor: optionalHexColorSchema,
  backgroundGradient: optionalSafeGradientSchema,
  backgroundImageUrl: optionalSafeAssetImageUrlSchema,
  backgroundOverlayOpacity: z.number().int().min(0).max(90).optional().default(35),
  backgroundBlur: z.number().int().min(0).max(24).optional().default(0),
  backgroundPattern: cardBackgroundPatternSchema.optional().default('none'),
  // Card surface & geometry
  surfaceStyle: cardSurfaceStyleSchema.optional().default('default'),
  cardMaxWidth: cardMaxWidthSchema.optional().default('md'),
  cardRadius: cardRadiusSchema.optional().default('lg'),
  shadow: cardShadowSchema.optional().default('md'),
  // Banner & avatar
  bannerImageUrl: optionalSafeAssetImageUrlSchema,
  bannerHeight: cardBannerHeightSchema.optional().default('md'),
  avatarShape: cardAvatarShapeSchema.optional().default('circle'),
  // Typography & interaction
  fontFamily: cardFontFamilySchema.optional().default('sans'),
  textAlign: cardTextAlignSchema.optional().default('center'),
  buttonHoverEffect: cardButtonHoverSchema.optional().default('lift'),
  // Power-user custom CSS
  customCss: z.string().max(4000, '自定义 CSS 最多 4,000 字符').optional().default('').transform(sanitizeCardCustomCss),
})

export type CardTheme = z.infer<typeof cardThemeSchema>

export function createDefaultCardTheme(preset: z.infer<typeof cardThemePresetSchema> = 'glass'): CardTheme {
  return cardThemeSchema.parse({ preset })
}

export const cardSeoSchema = z.object({
  metaTitle: z.string().trim().max(80).optional().default(''),
  metaDescription: z.string().trim().max(200).optional().default(''),
  ogImage: optionalSafeUrlSchema,
  noindex: z.boolean().default(false),
})

export const cardAnalyticsSchema = z.object({
  enableWebAnalytics: z.boolean().default(true),
})

export const cardPublicLocaleSchema = z.enum(PUBLIC_LOCALES)

export const cardLinkLocaleOverrideSchema = z.object({
  title: z.string().trim().max(80).optional(),
  subtitle: z.string().trim().max(140).optional(),
  actionText: z.string().trim().max(24).optional(),
  badge: z.string().trim().max(24).optional(),
})

export const cardLocaleOverrideSchema = z.object({
  title: z.string().trim().max(160).optional(),
  subtitle: z.string().trim().max(160).optional(),
  bio: z.string().trim().max(400).optional(),
  badge: z.string().trim().max(32).optional(),
  footerText: z.string().trim().max(240).optional(),
  links: z.record(z.string().max(64), cardLinkLocaleOverrideSchema).optional(),
})

export const cardI18nSchema = z.object({
  autoDetect: z.boolean().optional().default(true),
  defaultLocale: cardPublicLocaleSchema.optional().default('zh-CN'),
  showLanguageSwitcher: z.boolean().optional().default(true),
  translations: z.partialRecord(cardPublicLocaleSchema, cardLocaleOverrideSchema).optional().default({}),
})

export type CardLinkLocaleOverride = z.infer<typeof cardLinkLocaleOverrideSchema>
export type CardLocaleOverride = z.infer<typeof cardLocaleOverrideSchema>
export type CardI18nConfig = z.infer<typeof cardI18nSchema>

export function createDefaultCardI18n(defaultLocale: PublicLocale = 'zh-CN'): CardI18nConfig {
  return {
    autoDetect: true,
    defaultLocale,
    showLanguageSwitcher: true,
    translations: {},
  }
}

export function resolveCardI18n(input?: Partial<CardI18nConfig> | null): CardI18nConfig {
  if (!input) return createDefaultCardI18n()
  const parsed = cardI18nSchema.safeParse(input)
  return parsed.success ? parsed.data : createDefaultCardI18n()
}

export const cardBaseObjectSchema = z.object({
  slug: cardSlugSchema,
  enabled: z.boolean().default(true),
  renderMode: cardRenderModeSchema.default('standard'),
  title: z.string().trim().min(1, '卡片标题不能为空').max(120),
  subtitle: z.string().trim().max(120).optional().default(''),
  bio: z.string().trim().max(400).optional().default(''),
  avatarUrl: optionalSafeUrlSchema,
  badge: z.string().trim().max(32).optional().default(''),
  audioPreview: cardAudioPreviewSchema.optional(),
  theme: cardThemeSchema.default(() => createDefaultCardTheme('minimal')),
  socials: z.array(cardSocialItemSchema).max(12).default([]),
  links: z.array(cardLinkItemSchema).max(50).default([]),
  jsonSpec: cardJsonSpecSchema.optional(),
  i18n: cardI18nSchema.optional(),
  seo: cardSeoSchema.default({
    metaTitle: '',
    metaDescription: '',
    noindex: false,
  }),
  analytics: cardAnalyticsSchema.default({
    enableWebAnalytics: true,
  }),
  footerText: z.string().trim().max(240).optional().default(''),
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
export type CardLayout = z.infer<typeof cardLayoutSchema>
export type CardRenderMode = z.infer<typeof cardRenderModeSchema>
export type CardBackgroundType = z.infer<typeof cardBackgroundTypeSchema>
export type CardBackgroundPattern = z.infer<typeof cardBackgroundPatternSchema>
export type CardSurfaceStyle = z.infer<typeof cardSurfaceStyleSchema>
export type CardMaxWidth = z.infer<typeof cardMaxWidthSchema>
export type CardRadius = z.infer<typeof cardRadiusSchema>
export type CardShadow = z.infer<typeof cardShadowSchema>
export type CardBannerHeight = z.infer<typeof cardBannerHeightSchema>
export type CardAvatarShape = z.infer<typeof cardAvatarShapeSchema>
export type CardFontFamily = z.infer<typeof cardFontFamilySchema>
export type CardTextAlign = z.infer<typeof cardTextAlignSchema>
export type CardButtonHover = z.infer<typeof cardButtonHoverSchema>
export type CardAudioPreview = z.infer<typeof cardAudioPreviewSchema>
export type SocialPlatform = z.infer<typeof socialPlatformSchema>
export type CardSocialItem = z.infer<typeof cardSocialItemSchema>
export type CardLinkItem = z.infer<typeof cardLinkItemSchema>
export type CardInputRaw = z.input<typeof cardInputSchema>
export type CardInput = z.infer<typeof cardInputSchema>
export type CardConfig = z.infer<typeof cardConfigSchema>


