import type { CardButtonStyle, CardThemePreset, SocialPlatform } from '../schemas/card'

export interface CardThemeMeta {
  id: CardThemePreset
  label: string
  description: string
  pageClass: string
  cardClass: string
  titleClass: string
  subtitleClass: string
  bioClass: string
  linkClass: string
  linkHighlightClass: string
  socialClass: string
  footerClass: string
  badgeClass: string
  defaultAccent: string
}

export const CARD_THEMES: Record<CardThemePreset, CardThemeMeta> = {
  minimal: {
    id: 'minimal',
    label: '极简白',
    description: '干净克制的纸感卡片，通用性强',
    pageClass: 'bg-zinc-50 text-zinc-900',
    cardClass: 'bg-white border border-zinc-200/80 shadow-sm',
    titleClass: 'text-zinc-950',
    subtitleClass: 'text-zinc-500',
    bioClass: 'text-zinc-600',
    linkClass: 'bg-zinc-50 hover:bg-zinc-100 text-zinc-900 border border-zinc-200/90',
    linkHighlightClass: 'bg-zinc-950 hover:bg-zinc-800 text-white border border-zinc-950 shadow-sm',
    socialClass: 'bg-zinc-100 hover:bg-zinc-200 text-zinc-700',
    footerClass: 'text-zinc-400',
    badgeClass: 'bg-zinc-100 text-zinc-700 border border-zinc-200',
    defaultAccent: '#18181b',
  },
  glass: {
    id: 'glass',
    label: '雾面玻璃',
    description: '柔和渐变底色配半透明磨砂按钮',
    pageClass: 'bg-gradient-to-br from-indigo-50 via-white to-sky-50 text-slate-900',
    cardClass: 'bg-white/75 backdrop-blur-xl border border-white/80 shadow-lg shadow-indigo-500/5',
    titleClass: 'text-slate-950',
    subtitleClass: 'text-indigo-600/80',
    bioClass: 'text-slate-600',
    linkClass: 'bg-white/80 hover:bg-white text-slate-900 border border-slate-200/70 shadow-xs',
    linkHighlightClass: 'bg-indigo-600 hover:bg-indigo-500 text-white border border-indigo-500 shadow-md shadow-indigo-500/20',
    socialClass: 'bg-white/80 hover:bg-white text-slate-700 border border-slate-200/70',
    footerClass: 'text-slate-400',
    badgeClass: 'bg-indigo-50 text-indigo-700 border border-indigo-200/70',
    defaultAccent: '#4f46e5',
  },
  midnight: {
    id: 'midnight',
    label: '暗夜曜石',
    description: '高对比深色风格，适合极客与创作者',
    pageClass: 'bg-zinc-950 text-zinc-100',
    cardClass: 'bg-zinc-900/90 border border-zinc-800 shadow-2xl shadow-black/50',
    titleClass: 'text-white',
    subtitleClass: 'text-zinc-400',
    bioClass: 'text-zinc-300',
    linkClass: 'bg-zinc-800/80 hover:bg-zinc-800 text-zinc-100 border border-zinc-700/80',
    linkHighlightClass: 'bg-indigo-500 hover:bg-indigo-400 text-white border border-indigo-400/50 shadow-md shadow-indigo-500/25',
    socialClass: 'bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700/60',
    footerClass: 'text-zinc-500',
    badgeClass: 'bg-zinc-800 text-zinc-200 border border-zinc-700',
    defaultAccent: '#6366f1',
  },
  sunset: {
    id: 'sunset',
    label: '暖阳余晖',
    description: '温暖柔和的琥珀桃色，适合社媒主页',
    pageClass: 'bg-gradient-to-b from-amber-50 via-orange-50/70 to-rose-50 text-stone-900',
    cardClass: 'bg-white/85 backdrop-blur-md border border-orange-200/60 shadow-lg shadow-orange-500/10',
    titleClass: 'text-stone-900',
    subtitleClass: 'text-orange-700/80',
    bioClass: 'text-stone-600',
    linkClass: 'bg-orange-50/70 hover:bg-orange-100/80 text-stone-900 border border-orange-200/70',
    linkHighlightClass: 'bg-gradient-to-r from-orange-500 to-rose-500 hover:from-orange-600 hover:to-rose-600 text-white border border-transparent shadow-md shadow-orange-500/20',
    socialClass: 'bg-orange-100/70 hover:bg-orange-200/80 text-orange-800',
    footerClass: 'text-stone-400',
    badgeClass: 'bg-orange-100 text-orange-800 border border-orange-200',
    defaultAccent: '#f97316',
  },
  forest: {
    id: 'forest',
    label: '松林深绿',
    description: '沉稳清新的自然绿调',
    pageClass: 'bg-gradient-to-b from-emerald-950 via-teal-950 to-zinc-950 text-emerald-50',
    cardClass: 'bg-emerald-950/70 backdrop-blur-md border border-emerald-800/60 shadow-2xl',
    titleClass: 'text-white',
    subtitleClass: 'text-emerald-300/90',
    bioClass: 'text-emerald-100/80',
    linkClass: 'bg-emerald-900/50 hover:bg-emerald-900/80 text-emerald-50 border border-emerald-800/70',
    linkHighlightClass: 'bg-emerald-500 hover:bg-emerald-400 text-emerald-950 font-semibold border border-emerald-400',
    socialClass: 'bg-emerald-900/60 hover:bg-emerald-800/80 text-emerald-200 border border-emerald-800/70',
    footerClass: 'text-emerald-400/60',
    badgeClass: 'bg-emerald-900/80 text-emerald-200 border border-emerald-700/80',
    defaultAccent: '#10b981',
  },
  ocean: {
    id: 'ocean',
    label: '深海青蓝',
    description: '清爽明朗的海洋渐变视觉',
    pageClass: 'bg-gradient-to-br from-sky-950 via-slate-900 to-indigo-950 text-sky-50',
    cardClass: 'bg-slate-900/75 backdrop-blur-md border border-sky-800/50 shadow-2xl',
    titleClass: 'text-white',
    subtitleClass: 'text-sky-300',
    bioClass: 'text-slate-300',
    linkClass: 'bg-slate-800/70 hover:bg-slate-800 text-sky-50 border border-sky-800/50',
    linkHighlightClass: 'bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold border border-sky-400',
    socialClass: 'bg-slate-800/80 hover:bg-sky-900/80 text-sky-200 border border-sky-800/50',
    footerClass: 'text-slate-400',
    badgeClass: 'bg-sky-900/70 text-sky-200 border border-sky-700/60',
    defaultAccent: '#0ea5e9',
  },
}

export const BUTTON_RADIUS_CLASS: Record<CardButtonStyle, string> = {
  rounded: 'rounded-xl',
  pill: 'rounded-full',
  sharp: 'rounded-md',
}

export const SOCIAL_PLATFORM_META: Record<SocialPlatform, { label: string, icon: string }> = {
  github: { label: 'GitHub', icon: 'i-simple-icons-github' },
  x: { label: 'X / Twitter', icon: 'i-simple-icons-x' },
  youtube: { label: 'YouTube', icon: 'i-simple-icons-youtube' },
  bilibili: { label: 'Bilibili', icon: 'i-simple-icons-bilibili' },
  telegram: { label: 'Telegram', icon: 'i-simple-icons-telegram' },
  discord: { label: 'Discord', icon: 'i-simple-icons-discord' },
  instagram: { label: 'Instagram', icon: 'i-simple-icons-instagram' },
  tiktok: { label: 'TikTok', icon: 'i-simple-icons-tiktok' },
  linkedin: { label: 'LinkedIn', icon: 'i-simple-icons-linkedin' },
  wechat: { label: 'WeChat', icon: 'i-simple-icons-wechat' },
  email: { label: 'Email', icon: 'i-lucide-mail' },
  website: { label: 'Website', icon: 'i-lucide-globe' },
}

export const COMMON_LINK_ICONS = [
  { label: '外链箭头', value: 'i-lucide-arrow-up-right' },
  { label: '地球 / 官网', value: 'i-lucide-globe' },
  { label: '文档 / 博客', value: 'i-lucide-book-open' },
  { label: '商品 / 商店', value: 'i-lucide-shopping-bag' },
  { label: '视频 / 频道', value: 'i-lucide-play-circle' },
  { label: '邮件 / 联系', value: 'i-lucide-mail' },
  { label: '星标 / 推荐', value: 'i-lucide-sparkles' },
  { label: '下载 / 资源', value: 'i-lucide-download' },
  { label: '日程 / 预约', value: 'i-lucide-calendar' },
  { label: 'GitHub', value: 'i-simple-icons-github' },
  { label: 'X', value: 'i-simple-icons-x' },
  { label: 'YouTube', value: 'i-simple-icons-youtube' },
  { label: 'Bilibili', value: 'i-simple-icons-bilibili' },
  { label: 'Telegram', value: 'i-simple-icons-telegram' },
  { label: 'Discord', value: 'i-simple-icons-discord' },
] as const

export const CARD_GRADIENT_PRESETS = [
  {
    id: 'aurora',
    label: '极光靛蓝',
    css: 'linear-gradient(135deg, #e0e7ff 0%, #f5f3ff 45%, #e0f2fe 100%)',
  },
  {
    id: 'midnight-violet',
    label: '暗夜紫雾',
    css: 'linear-gradient(135deg, #09090b 0%, #1e1b4b 50%, #312e81 100%)',
  },
  {
    id: 'warm-peach',
    label: '落日蜜桃',
    css: 'linear-gradient(135deg, #fef3c7 0%, #ffedd5 50%, #ffe4e6 100%)',
  },
  {
    id: 'emerald-dusk',
    label: '深林青翠',
    css: 'linear-gradient(160deg, #022c22 0%, #0f766e 55%, #09090b 100%)',
  },
  {
    id: 'ocean-deep',
    label: '深海极夜',
    css: 'linear-gradient(135deg, #0c4a6e 0%, #0f172a 55%, #1e1b4b 100%)',
  },
  {
    id: 'obsidian-gold',
    label: '黑金流光',
    css: 'linear-gradient(135deg, #09090b 0%, #1c1917 55%, #451a03 100%)',
  },
  {
    id: 'soft-rose',
    label: '柔粉晨雾',
    css: 'linear-gradient(135deg, #fdf2f8 0%, #f5f3ff 50%, #ecfeff 100%)',
  },
  {
    id: 'cyber-mint',
    label: '赛博青蓝',
    css: 'linear-gradient(135deg, #020617 0%, #083344 50%, #134e4a 100%)',
  },
] as const

export const CARD_MAX_WIDTH_PX = {
  sm: '420px',
  md: '500px',
  lg: '620px',
  xl: '760px',
} as const

export const CARD_RADIUS_PX = {
  sm: '12px',
  md: '20px',
  lg: '28px',
  xl: '36px',
} as const

export const CARD_BANNER_HEIGHT_PX = {
  sm: '112px',
  md: '152px',
  lg: '196px',
} as const

export const CARD_AVATAR_RADIUS_PX = {
  circle: '9999px',
  rounded: '20px',
  square: '8px',
} as const

export const CARD_FONT_STACK = {
  sans: 'ui-sans-serif, system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif',
  serif: 'ui-serif, Georgia, Cambria, "Songti SC", "Noto Serif SC", serif',
  mono: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
} as const

export const CARD_SHADOW_CSS = {
  none: 'none',
  sm: '0 2px 10px rgba(0, 0, 0, 0.06)',
  md: '0 14px 36px rgba(0, 0, 0, 0.12)',
  lg: '0 26px 64px rgba(0, 0, 0, 0.24)',
} as const

export const DARK_THEME_PRESETS = new Set<CardThemePreset>(['midnight', 'forest', 'ocean'])

export function buildCardPatternCss(
  pattern: 'none' | 'dots' | 'grid' | 'mesh' | undefined,
  isDark: boolean,
): Record<string, string> {
  if (!pattern || pattern === 'none') return {}
  const dotColor = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.1)'
  const lineColor = isDark ? 'rgba(255,255,255,0.07)' : 'rgba(15,23,42,0.06)'
  switch (pattern) {
    case 'dots':
      return {
        backgroundImage: `radial-gradient(${dotColor} 1px, transparent 1px)`,
        backgroundSize: '20px 20px',
      }
    case 'grid':
      return {
        backgroundImage: `linear-gradient(to right, ${lineColor} 1px, transparent 1px), linear-gradient(to bottom, ${lineColor} 1px, transparent 1px)`,
        backgroundSize: '28px 28px',
      }
    case 'mesh':
      return {
        backgroundImage: isDark
          ? 'radial-gradient(at 15% 15%, rgba(99,102,241,0.28) 0px, transparent 52%), radial-gradient(at 85% 20%, rgba(14,165,233,0.24) 0px, transparent 50%), radial-gradient(at 50% 90%, rgba(236,72,153,0.18) 0px, transparent 55%)'
          : 'radial-gradient(at 15% 15%, rgba(99,102,241,0.16) 0px, transparent 52%), radial-gradient(at 85% 20%, rgba(14,165,233,0.16) 0px, transparent 50%), radial-gradient(at 50% 90%, rgba(244,114,182,0.14) 0px, transparent 55%)',
      }
  }
}

export const CARD_CUSTOM_CSS_SELECTORS = [
  '.redirector-card-page',
  '.redirector-card-shell',
  '.redirector-card',
  '.redirector-banner',
  '.redirector-avatar',
  '.redirector-title',
  '.redirector-subtitle',
  '.redirector-bio',
  '.redirector-social',
  '.redirector-link',
  '.redirector-footer',
] as const

export function sanitizeCardHexColor(raw?: string): string | null {
  if (!raw?.trim()) return null
  const trimmed = raw.trim()
  return /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(trimmed) ? trimmed : null
}

export function sanitizeCardGradient(raw?: string): string | null {
  if (!raw?.trim()) return null
  const trimmed = raw.trim()
  if (trimmed.length > 300 || /[;{}<>]|url\s*\(/i.test(trimmed)) return null
  return /^(?:linear|radial|conic)-gradient\(.+\)$/i.test(trimmed) ? trimmed : null
}

export function sanitizeCardImageUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  if (!trimmed || trimmed.length > 2048) return null
  if (trimmed.startsWith('/')) {
    return !trimmed.startsWith('//') && !/\s/.test(trimmed) ? trimmed : null
  }
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? trimmed : null
  }
  catch {
    return null
  }
}

export function formatCssUrlValue(safeUrl: string): string {
  return `url("${safeUrl.replace(/["\\()\r\n]/g, encodeURIComponent)}")`
}

