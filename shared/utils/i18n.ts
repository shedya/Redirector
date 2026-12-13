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
  | 'single'
  | 'album'
  | 'preSave'
  | 'officialRelease'
  | 'musicVideo'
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
    single: '单曲',
    album: '专辑',
    preSave: '预存',
    officialRelease: '官方发行',
    musicVideo: '音乐视频',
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
    single: '單曲',
    album: '專輯',
    preSave: '預存',
    officialRelease: '官方發行',
    musicVideo: '音樂影片',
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
    single: 'Single',
    album: 'Album',
    preSave: 'Pre-save',
    officialRelease: 'Official Release',
    musicVideo: 'Music Video',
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
    single: 'シングル',
    album: 'アルバム',
    preSave: '事前予約',
    officialRelease: '公式リリース',
    musicVideo: 'ミュージックビデオ',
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
    single: '싱글',
    album: '앨범',
    preSave: '사전 저장',
    officialRelease: '공식 발매',
    musicVideo: '뮤직비디오',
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
  // single
  单曲: 'single',
  單曲: 'single',
  single: 'single',
  シングル: 'single',
  싱글: 'single',
  // album
  专辑: 'album',
  專輯: 'album',
  album: 'album',
  アルバム: 'album',
  앨범: 'album',
  // preSave
  预存: 'preSave',
  預存: 'preSave',
  'pre-save': 'preSave',
  presave: 'preSave',
  事前予約: 'preSave',
  '사전 저장': 'preSave',
  // officialRelease
  官方发行: 'officialRelease',
  官方發行: 'officialRelease',
  'official release': 'officialRelease',
  公式リリース: 'officialRelease',
  '공식 발매': 'officialRelease',
  // musicVideo
  音乐视频: 'musicVideo',
  音樂影片: 'musicVideo',
  'music video': 'musicVideo',
  ミュージックビデオ: 'musicVideo',
  뮤직비디오: 'musicVideo',
}

export type SpecI18nMap = Partial<Record<PublicLocale, Record<string, Record<string, string>>>>

const SAFE_SPEC_I18N_PROPS = new Set([
  'title',
  'subtitle',
  'badge',
  'bio',
  'actionText',
  'description',
  'label',
  'hint',
  'content',
  'body',
  'caption',
  'value',
])

const AUTO_PHRASE_SPEC_PROPS: Record<string, readonly string[]> = {
  MediaHero: ['subtitle', 'badge'],
  ProfileHeader: ['subtitle', 'badge'],
  ServiceRow: ['actionText', 'badge'],
  LinkButton: ['badge'],
}

/**
 * Extracts sanitized, text-only per-element translations from a json-render spec's `state.i18n`.
 */
export function extractSpecI18n(spec?: { state?: Record<string, unknown> } | null): SpecI18nMap {
  const rawI18n = spec?.state?.i18n
  if (!rawI18n || typeof rawI18n !== 'object' || Array.isArray(rawI18n)) {
    return {}
  }

  const out: SpecI18nMap = {}
  for (const locale of PUBLIC_LOCALES) {
    const rawLocaleMap = (rawI18n as Record<string, unknown>)[locale]
    if (!rawLocaleMap || typeof rawLocaleMap !== 'object' || Array.isArray(rawLocaleMap)) continue

    const cleanElements: Record<string, Record<string, string>> = {}
    for (const [elementId, rawElProps] of Object.entries(rawLocaleMap)) {
      if (!rawElProps || typeof rawElProps !== 'object' || Array.isArray(rawElProps)) continue
      const cleanProps: Record<string, string> = {}
      for (const [propName, rawVal] of Object.entries(rawElProps)) {
        if (!SAFE_SPEC_I18N_PROPS.has(propName)) continue
        if (typeof rawVal !== 'string') continue
        const trimmed = rawVal.trim()
        if (trimmed) {
          cleanProps[propName] = trimmed
        }
      }
      if (Object.keys(cleanProps).length > 0) {
        cleanElements[elementId] = cleanProps
      }
    }
    if (Object.keys(cleanElements).length > 0) {
      out[locale] = cleanElements
    }
  }
  return out
}

/**
 * Returns a localized clone of a json-render Spec using strict precedence:
 * 1. `cardOverride` (on `MediaHero` / `ProfileHeader` for title/subtitle/badge/bio)
 * 2. `spec.state.i18n[locale][elementId][prop]` (text-only whitelist; never overrides URLs)
 * 3. Built-in phrase auto-translation (`translateKnownPublicPhrase`) on known UI copy
 * 4. Original element prop value
 */
export function resolveLocalizedJsonSpec<
  T extends {
    root: string
    elements: Record<string, { type?: string, props?: Record<string, unknown> }>
    state?: Record<string, unknown>
  },
>(
  spec: T,
  locale: PublicLocale,
  cardOverride?: { title?: string, subtitle?: string, bio?: string, badge?: string } | null,
): T {
  const specI18n = extractSpecI18n(spec)
  const specOv = specI18n[locale] ?? {}
  const nextElements = {} as Record<string, T['elements'][string]>

  for (const [elementId, el] of Object.entries(spec.elements ?? {})) {
    const origProps = el.props && typeof el.props === 'object' ? el.props : {}
    const nextProps: Record<string, unknown> = { ...origProps }
    const overriddenProps = new Set<string>()
    const elOv = specOv[elementId]

    // 1. Admin card-level overrides for hero/profile headers
    if (cardOverride && (el.type === 'MediaHero' || el.type === 'ProfileHeader')) {
      const heroFields = el.type === 'ProfileHeader'
        ? (['title', 'subtitle', 'badge', 'bio'] as const)
        : (['title', 'subtitle', 'badge'] as const)
      for (const field of heroFields) {
        const val = cardOverride[field]?.trim()
        if (val) {
          nextProps[field] = val
          overriddenProps.add(field)
        }
      }
    }

    // 2. Embedded spec.state.i18n overrides (safe text props only)
    if (elOv) {
      for (const [propName, ovVal] of Object.entries(elOv)) {
        if (!SAFE_SPEC_I18N_PROPS.has(propName) || overriddenProps.has(propName)) continue
        nextProps[propName] = ovVal
        overriddenProps.add(propName)
      }
    }

    // 3. Built-in phrase auto-translation when no explicit override was set
    const autoProps = el.type ? AUTO_PHRASE_SPEC_PROPS[el.type] : undefined
    if (autoProps) {
      for (const propName of autoProps) {
        if (overriddenProps.has(propName)) continue
        const raw = nextProps[propName]
        if (typeof raw === 'string' && raw.trim()) {
          nextProps[propName] = translateKnownPublicPhrase(raw, locale)
        }
      }
    }

    nextElements[elementId] = {
      ...el,
      props: nextProps,
    } as T['elements'][string]
  }

  return {
    ...spec,
    elements: nextElements,
  }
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
