import * as z from 'zod'

/**
 * Official Cloudflare Workers Static Assets / Pages limits:
 * - _redirects: max 2,000 static + 100 dynamic rules, max 1,000 chars/line
 * - _headers: max 100 header rules, max 2,000 chars/line
 */
export const CF_MAX_STATIC_REDIRECTS = 2000
export const CF_MAX_DYNAMIC_REDIRECTS = 100
export const CF_MAX_REDIRECT_LINE_LENGTH = 1000
export const CF_MAX_HEADER_RULES = 100
export const CF_MAX_HEADER_LINE_LENGTH = 2000

export const RAW_REDIRECT_PATH_PREFIX = '/_r'
export const DIRECT_PASS_PATH_PREFIX = '/_d'

export const RESERVED_PATH_PREFIXES = [
  '/admin',
  '/api',
  '/_nuxt',
  '/__nuxt_error',
  '/cdn-cgi',
  RAW_REDIRECT_PATH_PREFIX,
  DIRECT_PASS_PATH_PREFIX,
] as const

export const RESERVED_EXACT_PATHS = [
  '/_redirects',
  '/_headers',
  '/_routes.json',
  '/favicon.ico',
  '/robots.txt',
  '/sitemap.xml',
  '/404',
  '/404.html',
  '/200.html',
] as const

export const RESERVED_CARD_SLUGS = new Set([
  'admin',
  'api',
  '_r',
  '_d',
  '_nuxt',
  '__nuxt_error',
  'cdn-cgi',
  '_redirects',
  '_headers',
  '_routes.json',
  'favicon.ico',
  'robots.txt',
  'sitemap.xml',
  '404',
  '404.html',
  '200.html',
])

const DOMAIN_REGEX = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/
const CARD_SLUG_REGEX = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,62}[A-Za-z0-9])?$/
const WHITESPACE_OR_CONTROL_REGEX = /[\s\r\n\t\x00-\x1f\x7f]/
const PLACEHOLDER_REGEX = /:([A-Za-z]\w*)/g

export function normalizeDomain(raw: string): string {
  return raw.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/:\d+$/, '')
}

export function normalizeRouteSource(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) return ''
  const withLeadingSlash = trimmed.startsWith('/') ? trimmed : `/${trimmed}`
  const collapsed = withLeadingSlash.replace(/\/{2,}/g, '/')
  return collapsed.length > 1 ? collapsed.replace(/\/+$/, '') : collapsed
}

export function isReservedPath(rawPath: string): boolean {
  const normalized = normalizeRouteSource(rawPath).toLowerCase()
  if (!normalized) return false

  for (const exact of RESERVED_EXACT_PATHS) {
    if (normalized === exact) return true
  }

  for (const prefix of RESERVED_PATH_PREFIXES) {
    if (normalized === prefix || normalized.startsWith(`${prefix}/`)) {
      return true
    }
  }

  return false
}

export function isDynamicRedirectSource(source: string): boolean {
  return source.includes('*') || /:[A-Za-z]\w*/.test(source)
}

export function isTrackableStaticSource(source: string): boolean {
  const normalized = normalizeRouteSource(source)
  if (!normalized || normalized === '/' || isDynamicRedirectSource(normalized)) {
    return false
  }
  const lower = normalized.toLowerCase()
  if (lower.endsWith('.html') || lower === '/index' || lower.endsWith('/index')) {
    return false
  }
  return true
}

export function validateRedirectSourcePattern(source: string): string | null {
  if (!source.startsWith('/')) {
    return '源路径必须以 / 开头'
  }
  if (WHITESPACE_OR_CONTROL_REGEX.test(source)) {
    return '源路径不能包含空格或控制字符'
  }
  if (source.includes('#') || source.includes('?')) {
    return 'Cloudflare _redirects 源路径不支持 ? 查询参数或 # 锚点'
  }
  if (source.split('/').some(seg => seg === '.' || seg === '..')) {
    return '源路径不能包含 "." 或 ".." 路径段'
  }
  if (isReservedPath(source)) {
    return `路径 "${source}" 属于系统保留路径，禁止配置跳转`
  }

  const splatCount = (source.match(/\*/g) || []).length
  if (splatCount > 1) {
    return '源路径最多只能包含一个 * 通配符（splat）'
  }

  const placeholders = [...source.matchAll(PLACEHOLDER_REGEX)].map(m => m[1])
  if (new Set(placeholders).size !== placeholders.length) {
    return '源路径中的命名占位符（:name）不能重复'
  }

  return null
}

export function validateRedirectTarget(target: string): string | null {
  const trimmed = target.trim()
  if (!trimmed) {
    return '目标地址不能为空'
  }
  if (WHITESPACE_OR_CONTROL_REGEX.test(trimmed)) {
    return '目标地址不能包含空格或换行符'
  }

  if (trimmed.startsWith('/')) {
    if (trimmed.startsWith('//')) {
      return '相对目标路径不能以 // 开头，请填写完整 https:// URL'
    }
    return null
  }

  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return '目标 URL 仅允许 http:// 或 https:// 协议'
    }
    return null
  }
  catch {
    return '目标地址必须是合法的 https:// URL 或站内相对路径（以 / 开头）'
  }
}

export const domainSchema = z
  .string()
  .transform(normalizeDomain)
  .refine(val => DOMAIN_REGEX.test(val), {
    message: '请输入合法域名（例如 go.example.com）',
  })

export const cardSlugSchema = z
  .string()
  .trim()
  .refine(val => CARD_SLUG_REGEX.test(val), {
    message: 'Slug 仅支持字母（区分大小写）、数字和短横线（1-64 字符，不能以短横线开头或结尾）',
  })
  .refine(val => !RESERVED_CARD_SLUGS.has(val.toLowerCase()), {
    message: '该 Slug 为系统保留名称，请更换',
  })

export const redirectStatusSchema = z.union([
  z.literal(301),
  z.literal(302),
  z.literal(303),
  z.literal(307),
  z.literal(308),
])

export type RedirectStatus = z.infer<typeof redirectStatusSchema>

export const safeHttpUrlSchema = z
  .string()
  .trim()
  .refine((val) => {
    if (!val) return false
    if (WHITESPACE_OR_CONTROL_REGEX.test(val)) return false
    try {
      const u = new URL(val)
      return u.protocol === 'https:' || u.protocol === 'http:'
    }
    catch {
      return false
    }
  }, {
    message: '请输入合法的 http:// 或 https:// URL',
  })

export const optionalSafeUrlSchema = z
  .string()
  .trim()
  .refine((val) => {
    if (!val) return true
    if (WHITESPACE_OR_CONTROL_REGEX.test(val)) return false
    if (val.startsWith('/') && !val.startsWith('//')) return true
    try {
      const u = new URL(val)
      return u.protocol === 'https:' || u.protocol === 'http:'
    }
    catch {
      return false
    }
  }, {
    message: '请输入合法的 URL 或站内相对路径',
  })
  .transform(val => (val === '' ? undefined : val))
  .optional()
