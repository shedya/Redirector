export const PUBLIC_LOCALES = ['zh-CN', 'zh-TW', 'en', 'ja', 'ko'] as const
export type PublicLocale = (typeof PUBLIC_LOCALES)[number]

export interface PublicLocaleMeta {
  code: PublicLocale
  label: string
  shortLabel: string
  htmlLang: string
}

export const PUBLIC_LOCALE_META: Record<PublicLocale, PublicLocaleMeta> = {
  'zh-CN': { code: 'zh-CN', label: '简体中文', shortLabel: '简中', htmlLang: 'zh-CN' },
  'zh-TW': { code: 'zh-TW', label: '繁體中文', shortLabel: '繁中', htmlLang: 'zh-TW' },
  en: { code: 'en', label: 'English', shortLabel: 'EN', htmlLang: 'en' },
  ja: { code: 'ja', label: '日本語', shortLabel: '日本語', htmlLang: 'ja' },
  ko: { code: 'ko', label: '한국어', shortLabel: '한국어', htmlLang: 'ko' },
}

export type PublicPhraseKey =
  | 'chooseService'
  | 'play'
  | 'download'
  | 'watch'
  | 'listen'
  | 'join'
  | 'visit'
  | 'copied'
  | 'playPreview'
  | 'pausePreview'
  | 'language'

export const PUBLIC_UI_STRINGS: Record<PublicLocale, Record<PublicPhraseKey, string>> = {
  'zh-CN': {
    chooseService: '选择收听平台',
    play: '播放',
    download: '下载',
    watch: '观看',
    listen: '收听',
    join: '订阅',
    visit: '访问',
    copied: '已复制到剪贴板',
    playPreview: '播放试听',
    pausePreview: '暂停试听',
    language: '语言',
  },
  'zh-TW': {
    chooseService: '選擇收聽平台',
    play: '播放',
    download: '下載',
    watch: '觀看',
    listen: '收聽',
    join: '訂閱',
    visit: '造訪',
    copied: '已複製到剪貼簿',
    playPreview: '播放試聽',
    pausePreview: '暫停試聽',
    language: '語言',
  },
  en: {
    chooseService: 'Choose music service',
    play: 'Play',
    download: 'Download',
    watch: 'Watch',
    listen: 'Listen',
    join: 'Join',
    visit: 'Visit',
    copied: 'Copied to clipboard',
    playPreview: 'Play preview',
    pausePreview: 'Pause preview',
    language: 'Language',
  },
  ja: {
    chooseService: '音楽サービスを選択',
    play: '再生',
    download: 'ダウンロード',
    watch: '視聴',
    listen: '聴く',
    join: '登録',
    visit: '開く',
    copied: 'クリップボードにコピーしました',
    playPreview: '試聴を再生',
    pausePreview: '試聴を一時停止',
    language: '言語',
  },
  ko: {
    chooseService: '음악 서비스 선택',
    play: '재생',
    download: '다운로드',
    watch: '시청',
    listen: '듣기',
    join: '구독',
    visit: '방문',
    copied: '클립보드에 복사되었습니다',
    playPreview: '미리듣기 재생',
    pausePreview: '미리듣기 일시정지',
    language: '언어',
  },
}

const PHRASE_ALIASES: Record<string, PublicPhraseKey> = {
  // chooseService
  选择收听平台: 'chooseService',
  选择音乐服务: 'chooseService',
  選擇收聽平台: 'chooseService',
  選擇音樂服務: 'chooseService',
  'choose music service': 'chooseService',
  'choose streaming service': 'chooseService',
  'choose service': 'chooseService',
  音楽サービスを選択: 'chooseService',
  配信サービスを選択: 'chooseService',
  '음악 서비스 선택': 'chooseService',
  // play
  播放: 'play',
  play: 'play',
  再生: 'play',
  재생: 'play',
  // download
  下载: 'download',
  下載: 'download',
  download: 'download',
  ダウンロード: 'download',
  다운로드: 'download',
  // watch
  观看: 'watch',
  觀看: 'watch',
  watch: 'watch',
  視聴: 'watch',
  시청: 'watch',
  // listen
  收听: 'listen',
  收聽: 'listen',
  listen: 'listen',
  聴く: 'listen',
  듣기: 'listen',
  // join
  订阅: 'join',
  訂閱: 'join',
  join: 'join',
  登録: 'join',
  구독: 'join',
  // visit
  访问: 'visit',
  造訪: 'visit',
  visit: 'visit',
  開く: 'visit',
  방문: 'visit',
}

/**
 * Resolves a browser language tag (or prioritized list like `navigator.languages`)
 * into one of the 5 supported public locales.
 */
export function resolvePublicLocale(
  preferred?: string | readonly string[] | null,
  fallback: PublicLocale = 'zh-CN',
): PublicLocale {
  const candidates = Array.isArray(preferred)
    ? preferred
    : (typeof preferred === 'string' && preferred.trim() ? [preferred] : [])

  for (const raw of candidates) {
    const tag = String(raw || '').trim().toLowerCase().replace(/_/g, '-')
    if (!tag) continue
    if (tag === 'zh-tw' || tag === 'zh-hk' || tag === 'zh-mo' || tag.startsWith('zh-hant')) {
      return 'zh-TW'
    }
    if (tag === 'zh' || tag === 'zh-cn' || tag === 'zh-sg' || tag.startsWith('zh-hans') || tag.startsWith('zh-')) {
      return 'zh-CN'
    }
    if (tag === 'ja' || tag.startsWith('ja-')) return 'ja'
    if (tag === 'ko' || tag.startsWith('ko-')) return 'ko'
    if (tag === 'en' || tag.startsWith('en-')) return 'en'
  }

  return fallback
}

/**
 * Detects whether a phrase matches one of the built-in translatable Smart Link UI phrases.
 */
export function detectKnownPublicPhraseKey(text?: string | null): PublicPhraseKey | null {
  const normalized = text?.trim().toLowerCase()
  if (!normalized) return null
  return PHRASE_ALIASES[normalized] ?? null
}

/**
 * Translates a known built-in UI phrase into the target locale, leaving custom text untouched.
 */
export function translateKnownPublicPhrase(text: string | undefined | null, locale: PublicLocale): string {
  if (!text) return ''
  const key = detectKnownPublicPhraseKey(text)
  if (!key) return text
  return PUBLIC_UI_STRINGS[locale]?.[key] ?? text
}
