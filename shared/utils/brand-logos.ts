/**
 * Self-maintained Brand Wordmark Logo Library for Redirector Smart Link & Card pages.
 *
 * All logos are pure inline SVGs so they work identically across:
 * 1. Admin live preview (`CardRenderer.vue`)
 * 2. Nuxt SSG prerendering (`pnpm run build:site`)
 * 3. Cloudflare 1-click Direct Upload standalone HTML (`static-site-renderer.ts`, 0 Worker quota)
 *
 * To add a new brand logo, append a new entry to `BRAND_LOGO_LIBRARY` below.
 */
import { MUSIC_BRAND_ICONS } from './brand-icons'

export interface BrandLogoEntry {
  id: string
  label: string
  category: 'music' | 'video' | 'general'
  defaultActionText: string
  defaultUrl: string
  fallbackIcon: string
  renderSvg: (isDark: boolean) => string
}

const ICON_BODY = Object.fromEntries(
  MUSIC_BRAND_ICONS.map(item => [item.key, item.svgBody]),
) as Record<string, string>

const APPLE_GLYPH_PATH = 'M213.803 167.031c.442 47.579 41.739 63.412 42.197 63.614-.349 1.116-6.599 22.563-21.757 44.716-13.104 19.153-26.705 38.235-48.129 38.63-21.052.388-27.821-12.484-51.889-12.484-24.061 0-31.582 12.088-51.51 12.871-20.68.783-36.427-20.71-49.64-39.793-26.999-39.033-47.632-110.3-19.928-158.406 13.763-23.889 38.359-39.017 65.056-39.405 20.307-.387 39.474 13.662 51.888 13.662 12.407 0 35.699-16.896 60.186-14.414 10.251.427 39.026 4.141 57.503 31.187-1.489.922-34.334 20.044-33.977 59.822M174.239 50.199c10.979-13.29 18.369-31.791 16.353-50.199-15.826.636-34.962 10.546-46.314 23.828-10.173 11.762-19.082 30.589-16.678 48.633 17.639 1.365 35.659-8.964 46.639-22.262'

const TIDAL_WORDMARK_PATH = 'M203.294 8.504v11.264h-16.997v46.616h-13.142V19.768h-16.997V8.504h47.136Zm52.547.001v57.879h-13.219V8.505h13.219Zm233.295-.001v46.458H512v11.422h-36.084V8.504h13.22Zm-72.29 0 23.843 57.88h-14.53l-4.229-11.42h-24.405l-4.266 11.42h-14.139l24.078-57.88h13.648Zm-95.579 0c15.801 0 31.524 8.367 31.524 28.783 0 19.243-15.41 29.096-30.741 29.096l-22.199.001V8.504h21.416Zm-.078 11.264h-8.51v35.272h8.198c11.029 0 18.383-6.881 18.383-17.832 0-10.403-7.432-17.44-18.071-17.44Zm88.598 2.276-8.718 22.637h17.356l-8.638-22.637Z'
const TIDAL_DIAMONDS_PATH = 'M50.825 33.88 67.767 50.822 50.825 67.765 33.883 50.822 50.825 33.88ZM16.941.001 33.883 16.939 16.941 33.881 0 16.939 16.941.001Zm67.766 0 16.941 16.938-16.941 16.942-16.942-16.942-16.94 16.941-16.942-16.943L50.825 0l16.942 16.937L84.707.001Z'

const SANS_FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Inter", "Helvetica Neue", Arial, sans-serif'

export const BRAND_LOGO_LIBRARY: BrandLogoEntry[] = [
  {
    id: 'apple-music',
    label: 'Apple Music',
    category: 'music',
    defaultActionText: '播放',
    defaultUrl: 'https://music.apple.com',
    fallbackIcon: 'i-simple-icons-applemusic',
    renderSvg: (isDark) => {
      const ink = isDark ? '#ffffff' : '#09090b'
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 148 32" height="28" role="img" aria-label="Apple Music"><g transform="translate(0,4.5) scale(0.069)" fill="${ink}"><path d="${APPLE_GLYPH_PATH}"/></g><text x="22" y="23.5" fill="${ink}" font-family='${SANS_FONT}' font-size="22.5" font-weight="700" letter-spacing="-0.6">music</text></svg>`
    },
  },
  {
    id: 'itunes-store',
    label: 'iTunes Store',
    category: 'music',
    defaultActionText: '下载',
    defaultUrl: 'https://music.apple.com',
    fallbackIcon: 'i-simple-icons-itunes',
    renderSvg: (isDark) => {
      const ink = isDark ? '#f4f4f5' : '#18181b'
      const gradId = isDark ? 'itg-d' : 'itg-l'
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 166 32" height="28" role="img" aria-label="iTunes Store"><defs><linearGradient id="${gradId}" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#f43f8e"/><stop offset="50%" stop-color="#c026d3"/><stop offset="100%" stop-color="#6366f1"/></linearGradient></defs><rect x="0" y="3" width="26" height="26" rx="6.5" fill="url(#${gradId})"/><polygon points="13,7.5 14.9,12.1 19.8,12.5 16,15.7 17.2,20.5 13,17.9 8.8,20.5 10,15.7 6.2,12.5 11.1,12.1" fill="#ffffff"/><text x="34" y="21.5" fill="${ink}" font-family='${SANS_FONT}' font-size="16" font-weight="500" letter-spacing="-0.2">iTunes Store</text></svg>`
    },
  },
  {
    id: 'spotify',
    label: 'Spotify',
    category: 'music',
    defaultActionText: '播放',
    defaultUrl: 'https://open.spotify.com',
    fallbackIcon: 'i-simple-icons-spotify',
    renderSvg: () => {
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 132 32" height="28" role="img" aria-label="Spotify"><g transform="translate(0,2) scale(1.16)" style="color:#1DB954">${ICON_BODY.spotify}</g><text x="36" y="22.5" fill="#1DB954" font-family='${SANS_FONT}' font-size="19.5" font-weight="800" letter-spacing="-0.5">Spotify</text></svg>`
    },
  },
  {
    id: 'youtube',
    label: 'YouTube',
    category: 'video',
    defaultActionText: '播放',
    defaultUrl: 'https://youtube.com',
    fallbackIcon: 'i-simple-icons-youtube',
    renderSvg: (isDark) => {
      const ink = isDark ? '#ffffff' : '#111111'
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 144 32" height="28" role="img" aria-label="YouTube"><rect x="0" y="5" width="32" height="22" rx="6.5" fill="#FF0000"/><polygon points="13,11 22,16 13,21" fill="#ffffff"/><text x="38" y="22.5" fill="${ink}" font-family='${SANS_FONT}' font-size="19.5" font-weight="800" letter-spacing="-0.8">YouTube</text></svg>`
    },
  },
  {
    id: 'youtube-music',
    label: 'YouTube Music',
    category: 'music',
    defaultActionText: '播放',
    defaultUrl: 'https://music.youtube.com',
    fallbackIcon: 'i-simple-icons-youtubemusic',
    renderSvg: (isDark) => {
      const ink = isDark ? '#ffffff' : '#111111'
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 176 32" height="28" role="img" aria-label="YouTube Music"><circle cx="13" cy="16" r="12.5" fill="#FF0000"/><circle cx="13" cy="16" r="7.5" fill="none" stroke="#ffffff" stroke-width="1.4"/><polygon points="10.8,12.2 17.5,16 10.8,19.8" fill="#ffffff"/><text x="32" y="21.5" fill="${ink}" font-family='${SANS_FONT}' font-size="16.5" font-weight="700" letter-spacing="-0.5">YouTube Music</text></svg>`
    },
  },
  {
    id: 'tidal',
    label: 'TIDAL',
    category: 'music',
    defaultActionText: '播放',
    defaultUrl: 'https://tidal.com',
    fallbackIcon: 'i-simple-icons-tidal',
    renderSvg: (isDark) => {
      const ink = isDark ? '#ffffff' : '#09090b'
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 68" height="19" role="img" aria-label="TIDAL"><g fill="${ink}"><path d="${TIDAL_WORDMARK_PATH}"/><path d="${TIDAL_DIAMONDS_PATH}"/></g></svg>`
    },
  },
  {
    id: 'amazon-music',
    label: 'Amazon Music',
    category: 'music',
    defaultActionText: '播放',
    defaultUrl: 'https://music.amazon.com',
    fallbackIcon: 'i-simple-icons-amazonmusic',
    renderSvg: (isDark) => {
      const ink = isDark ? '#ffffff' : '#0f172a'
      const accent = '#00A8E1'
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 166 32" height="28" role="img" aria-label="Amazon Music"><rect x="0" y="3" width="26" height="26" rx="6.5" fill="${accent}"/><path d="M6.5 17.2c4.2 2.8 8.8 2.8 13 0" fill="none" stroke="#ffffff" stroke-width="2.1" stroke-linecap="round"/><path d="M17.2 15.6l2.8 1.2-.8 2.9" fill="none" stroke="#ffffff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/><text x="34" y="21.5" fill="${ink}" font-family='${SANS_FONT}' font-size="16" font-weight="700" letter-spacing="-0.3">amazon <tspan fill="${accent}" font-weight="600">music</tspan></text></svg>`
    },
  },
  {
    id: 'deezer',
    label: 'Deezer',
    category: 'music',
    defaultActionText: '播放',
    defaultUrl: 'https://deezer.com',
    fallbackIcon: 'i-simple-icons-deezer',
    renderSvg: (isDark) => {
      const ink = isDark ? '#ffffff' : '#09090b'
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 138 32" height="28" role="img" aria-label="DEEZER"><g transform="translate(0,2) scale(1.16)" style="color:#A238FF">${ICON_BODY.deezer}</g><text x="36" y="22" fill="${ink}" font-family='${SANS_FONT}' font-size="16.5" font-weight="900" letter-spacing="0.4">DEEZER</text></svg>`
    },
  },
  {
    id: 'soundcloud',
    label: 'SoundCloud',
    category: 'music',
    defaultActionText: '播放',
    defaultUrl: 'https://soundcloud.com',
    fallbackIcon: 'i-simple-icons-soundcloud',
    renderSvg: (isDark) => {
      const ink = isDark ? '#ffffff' : '#111111'
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 156 32" height="28" role="img" aria-label="SoundCloud"><g transform="translate(0,2) scale(1.16)" style="color:#FF5500">${ICON_BODY.soundcloud}</g><text x="36" y="21.5" fill="${ink}" font-family='${SANS_FONT}' font-size="16" font-weight="700" letter-spacing="-0.3">SoundCloud</text></svg>`
    },
  },
  {
    id: 'netease-music',
    label: '网易云音乐',
    category: 'music',
    defaultActionText: '播放',
    defaultUrl: 'https://music.163.com',
    fallbackIcon: 'i-simple-icons-neteasecloudmusic',
    renderSvg: (isDark) => {
      const ink = isDark ? '#ffffff' : '#18181b'
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 144 32" height="28" role="img" aria-label="网易云音乐"><g transform="translate(0,2.5) scale(1.12)" style="color:#D43C33">${ICON_BODY.neteasecloudmusic}</g><text x="35" y="21.5" fill="${ink}" font-family='${SANS_FONT}' font-size="15.5" font-weight="700">网易云音乐</text></svg>`
    },
  },
  {
    id: 'qq-music',
    label: 'QQ 音乐',
    category: 'music',
    defaultActionText: '播放',
    defaultUrl: 'https://y.qq.com',
    fallbackIcon: 'i-lucide-music',
    renderSvg: (isDark) => {
      const ink = isDark ? '#ffffff' : '#18181b'
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 32" height="28" role="img" aria-label="QQ 音乐"><circle cx="13.5" cy="16" r="12.5" fill="#12B76A"/><path d="M16.5 9.5v9.2a2.8 2.8 0 1 1-1.8-2.6V12l-4.6 1.1v7.1a2.8 2.8 0 1 1-1.8-2.6v-6.5l8.2-1.6Z" fill="#FFE135"/><text x="34" y="21.5" fill="${ink}" font-family='${SANS_FONT}' font-size="16" font-weight="700">QQ 音乐</text></svg>`
    },
  },
  {
    id: 'bilibili',
    label: 'bilibili',
    category: 'video',
    defaultActionText: '观看',
    defaultUrl: 'https://www.bilibili.com',
    fallbackIcon: 'i-simple-icons-bilibili',
    renderSvg: () => {
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 124 32" height="28" role="img" aria-label="bilibili"><g transform="translate(0,2.5) scale(1.12)" style="color:#FB7299">${ICON_BODY.bilibili}</g><text x="35" y="22" fill="#FB7299" font-family='${SANS_FONT}' font-size="18.5" font-weight="800" letter-spacing="-0.3">bilibili</text></svg>`
    },
  },
  {
    id: 'listen',
    label: 'LISTEN',
    category: 'general',
    defaultActionText: 'LISTEN',
    defaultUrl: 'https://example.com',
    fallbackIcon: 'i-lucide-headphones',
    renderSvg: (isDark) => {
      const ink = isDark ? '#ffffff' : '#09090b'
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 124 32" height="26" role="img" aria-label="LISTEN"><text x="1" y="24" fill="${ink}" font-family='${SANS_FONT}' font-size="24" font-weight="900" font-style="italic" letter-spacing="1.2">LISTEN</text></svg>`
    },
  },
  {
    id: 'newsletter',
    label: '邮件订阅',
    category: 'general',
    defaultActionText: 'Join',
    defaultUrl: 'mailto:hello@example.com',
    fallbackIcon: 'i-lucide-mail',
    renderSvg: (isDark) => {
      const ink = isDark ? '#ffffff' : '#09090b'
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 38 32" height="28" role="img" aria-label="Newsletter"><rect x="2" y="7" width="28" height="20" rx="3.5" fill="none" stroke="${ink}" stroke-width="2.1"/><path d="M3.5 9 16 18.5 28.5 9" fill="none" stroke="${ink}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/><circle cx="30" cy="8" r="5" fill="#EF4444"/></svg>`
    },
  },
]

const BRAND_LOGO_MAP = new Map<string, BrandLogoEntry>(
  BRAND_LOGO_LIBRARY.map(entry => [entry.id, entry]),
)

export function getBrandLogoEntry(id?: string | null): BrandLogoEntry | null {
  if (!id?.trim()) return null
  return BRAND_LOGO_MAP.get(id.trim().toLowerCase()) ?? null
}

export function renderBrandLogoSvg(id: string | undefined | null, isDark = false): string | null {
  const entry = getBrandLogoEntry(id)
  return entry ? entry.renderSvg(isDark) : null
}
