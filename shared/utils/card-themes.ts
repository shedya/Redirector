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
