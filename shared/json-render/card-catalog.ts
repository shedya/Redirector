import {
  autoFixSpec,
  compileSpecStream,
  defineCatalog,
  validateSpec,
  type Spec,
} from '@json-render/core'
import { schema } from '@json-render/vue/schema'
import * as z from 'zod'
import { validateRedirectTarget } from '../schemas/common'
import { BRAND_LOGO_LIBRARY } from '../utils/brand-logos'

export const CARD_JSON_SPEC_MAX_ELEMENTS = 80
export const CARD_JSON_SPEC_MAX_BYTES = 64 * 1024

export const CARD_SOCIAL_PLATFORMS = [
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
] as const

export type CardCatalogSocialPlatform = (typeof CARD_SOCIAL_PLATFORMS)[number]

const safeLinkUrlSchema = z
  .string()
  .trim()
  .min(1, '链接地址不能为空')
  .max(2048)
  .refine((val) => {
    if (val.startsWith('mailto:')) {
      return val.length > 7 && !/\s/.test(val)
    }
    return validateRedirectTarget(val) === null
  }, {
    message: '仅支持 https://、http://、mailto: 或站内相对路径（/slug）',
  })

const safeImageUrlSchema = z
  .string()
  .trim()
  .min(1, '图片地址不能为空')
  .max(2048)
  .refine((val) => {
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
    message: '图片地址仅支持 https://、http:// 或站内路径',
  })

const optionalSafeImageUrlSchema = z
  .union([safeImageUrlSchema, z.literal(''), z.null()])
  .transform(v => (typeof v === 'string' && v.trim() ? v.trim() : undefined))
  .optional()

const optionalSafeLinkUrlSchema = z
  .union([safeLinkUrlSchema, z.literal(''), z.null()])
  .transform(v => (typeof v === 'string' && v.trim() ? v.trim() : undefined))
  .optional()

export const cardRenderCatalog = defineCatalog(schema, {
  components: {
    Stack: {
      props: z.object({
        direction: z.enum(['vertical', 'horizontal']).optional(),
        gap: z.enum(['xs', 'sm', 'md', 'lg']).optional(),
        align: z.enum(['start', 'center', 'end', 'stretch']).optional(),
      }),
      slots: ['default'],
      description: 'Flex container that stacks child components vertically or horizontally with consistent spacing.',
      example: { direction: 'vertical', gap: 'md', align: 'stretch' },
    },
    Grid: {
      props: z.object({
        columns: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
        gap: z.enum(['xs', 'sm', 'md']).optional(),
      }),
      slots: ['default'],
      description: 'Responsive Bento grid layout (1 to 3 columns) for LinkTile, Metric, ImageCard, or Section items.',
      example: { columns: 2, gap: 'sm' },
    },
    Section: {
      props: z.object({
        title: z.string().trim().max(80).nullable().optional(),
        subtitle: z.string().trim().max(160).nullable().optional(),
        variant: z.enum(['subtle', 'outline', 'accent']).optional(),
        padding: z.enum(['sm', 'md', 'lg']).optional(),
      }),
      slots: ['default'],
      description: 'Grouped Bento card container with optional heading, subtitle, and visual surface treatment.',
      example: { title: 'Featured Projects', variant: 'subtle', padding: 'md' },
    },
    ProfileHeader: {
      props: z.object({
        title: z.string().trim().min(1).max(80),
        subtitle: z.string().trim().max(120).nullable().optional(),
        bio: z.string().trim().max(400).nullable().optional(),
        avatarUrl: optionalSafeImageUrlSchema,
        badge: z.string().trim().max(32).nullable().optional(),
        align: z.enum(['center', 'left']).optional(),
      }),
      slots: [],
      description: 'Creator or brand profile header with avatar (or auto initials), title, optional badge, handle, and bio.',
      example: { title: 'Shedya', subtitle: '@shedya', badge: 'Creator', bio: 'Building edge tools on Cloudflare.', align: 'center' },
    },
    SocialBar: {
      props: z.object({
        items: z.array(z.object({
          platform: z.enum(CARD_SOCIAL_PLATFORMS),
          url: safeLinkUrlSchema,
          label: z.string().trim().max(40).nullable().optional(),
        })).min(1).max(12),
        align: z.enum(['center', 'left']).optional(),
      }),
      slots: [],
      description: 'Row of circular social media icon links (GitHub, X, YouTube, Bilibili, Telegram, Discord, Email, Website, etc.).',
      example: {
        items: [
          { platform: 'github', url: 'https://github.com/shedya', label: 'GitHub' },
          { platform: 'x', url: 'https://x.com/shedya', label: 'X' },
        ],
        align: 'center',
      },
    },
    LinkButton: {
      props: z.object({
        title: z.string().trim().min(1).max(80),
        url: safeLinkUrlSchema,
        subtitle: z.string().trim().max(140).nullable().optional(),
        icon: z.string().trim().max(64).nullable().optional(),
        badge: z.string().trim().max(24).nullable().optional(),
        highlight: z.boolean().optional(),
      }),
      slots: [],
      description: 'Full-width primary bio-link button with icon, title, subtitle, optional badge, and highlight styling.',
      example: { title: 'GitHub Repository', subtitle: 'Open-source edge shortlink router', url: 'https://github.com/shedya/Redirector', icon: 'i-simple-icons-github', badge: 'HOT', highlight: true },
    },
    LinkTile: {
      props: z.object({
        title: z.string().trim().min(1).max(60),
        url: safeLinkUrlSchema,
        description: z.string().trim().max(120).nullable().optional(),
        icon: z.string().trim().max(64).nullable().optional(),
        badge: z.string().trim().max(24).nullable().optional(),
        accent: z.boolean().optional(),
      }),
      slots: [],
      description: 'Compact Bento grid link tile best placed inside a 2-column Grid.',
      example: { title: 'Docs', description: 'Quick start guide', url: 'https://developers.cloudflare.com', icon: 'i-lucide-book-open' },
    },
    Metric: {
      props: z.object({
        label: z.string().trim().min(1).max(40),
        value: z.string().trim().min(1).max(32),
        hint: z.string().trim().max(60).nullable().optional(),
        icon: z.string().trim().max(64).nullable().optional(),
      }),
      slots: [],
      description: 'Compact KPI or stat block displaying a highlighted metric value and label (great inside Grid).',
      example: { label: 'Edge Latency', value: '< 15ms', hint: '0 Worker quota', icon: 'i-lucide-zap' },
    },
    Callout: {
      props: z.object({
        title: z.string().trim().min(1).max(80),
        body: z.string().trim().max(280).nullable().optional(),
        tone: z.enum(['info', 'success', 'warning', 'accent']).optional(),
        icon: z.string().trim().max(64).nullable().optional(),
      }),
      slots: [],
      description: 'Highlighted announcement or status banner for launches, availability, or key notices.',
      example: { title: 'Open for Collaborations', body: 'Available for Q2 edge architecture consulting.', tone: 'accent', icon: 'i-lucide-sparkles' },
    },
    Text: {
      props: z.object({
        content: z.string().trim().min(1).max(500),
        variant: z.enum(['heading', 'subheading', 'body', 'muted']).optional(),
        align: z.enum(['left', 'center', 'right']).optional(),
      }),
      slots: [],
      description: 'Typography block for section headings, paragraphs, or subtle footer captions.',
      example: { content: 'Powered by Redirector', variant: 'muted', align: 'center' },
    },
    BadgeGroup: {
      props: z.object({
        items: z.array(z.object({
          label: z.string().trim().min(1).max(32),
          icon: z.string().trim().max(64).nullable().optional(),
          tone: z.enum(['default', 'accent']).optional(),
        })).min(1).max(16),
        align: z.enum(['left', 'center']).optional(),
      }),
      slots: [],
      description: 'Wrapping row of skill tags, topic pills, or status badges.',
      example: { items: [{ label: 'Nuxt 4', tone: 'accent' }, { label: 'Cloudflare Workers' }], align: 'center' },
    },
    ImageCard: {
      props: z.object({
        src: safeImageUrlSchema,
        alt: z.string().trim().min(1).max(120),
        caption: z.string().trim().max(160).nullable().optional(),
        href: optionalSafeLinkUrlSchema,
        aspect: z.enum(['wide', 'square', 'auto']).optional(),
      }),
      slots: [],
      description: 'Responsive image showcase card with optional caption and clickable destination link.',
      example: { src: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=800&q=80', alt: 'Cover artwork', caption: 'Latest release', aspect: 'wide' },
    },
    Divider: {
      props: z.object({
        label: z.string().trim().max(40).nullable().optional(),
      }),
      slots: [],
      description: 'Subtle horizontal divider with optional centered label text.',
      example: { label: 'Quick Links' },
    },
    ActionButton: {
      props: z.object({
        label: z.string().trim().min(1).max(64),
        hint: z.string().trim().max(100).nullable().optional(),
        icon: z.string().trim().max(64).nullable().optional(),
        variant: z.enum(['solid', 'soft', 'outline']).optional(),
      }),
      slots: [],
      description: 'Interactive button that triggers a catalog action via element "on.press" (e.g. copy_text or open_url).',
      example: { label: 'Copy Contact Email', icon: 'i-lucide-copy', variant: 'soft' },
    },
    MediaHero: {
      props: z.object({
        coverUrl: optionalSafeImageUrlSchema,
        title: z.string().trim().min(1).max(160),
        subtitle: z.string().trim().max(120).nullable().optional(),
        badge: z.string().trim().max(32).nullable().optional(),
        audioUrl: optionalSafeImageUrlSchema,
        audioArtist: z.string().trim().max(80).nullable().optional(),
        audioTitle: z.string().trim().max(120).nullable().optional(),
        align: z.enum(['center', 'left']).optional(),
      }),
      slots: [],
      description: 'Square media/release hero with cover artwork, optional built-in HTML5 audio preview player, multi-line title, and subtitle.',
      example: {
        coverUrl: '/cover.jpg',
        title: 'Release Title',
        subtitle: '选择收听平台',
        audioUrl: '/preview.mp3',
        align: 'center',
      },
    },
    ServiceList: {
      props: z.object({
        title: z.string().trim().max(80).nullable().optional(),
        variant: z.enum(['card', 'glass', 'plain']).optional(),
      }),
      slots: ['default'],
      description: 'Unified floating list card container with hairline dividers between ServiceRow items.',
      example: { variant: 'card' },
    },
    ServiceRow: {
      props: z.object({
        title: z.string().trim().min(1).max(80),
        url: safeLinkUrlSchema,
        brandLogo: z.string().trim().max(48).nullable().optional(),
        logoUrl: optionalSafeImageUrlSchema,
        icon: z.string().trim().max(64).nullable().optional(),
        subtitle: z.string().trim().max(120).nullable().optional(),
        actionText: z.string().trim().max(24).nullable().optional(),
        badge: z.string().trim().max(24).nullable().optional(),
        highlight: z.boolean().optional(),
      }),
      slots: [],
      description: 'Horizontal platform service row with built-in SVG brand wordmark (brandLogo) or custom logoUrl on the left and a CTA button (actionText) on the right.',
      example: {
        title: 'Spotify',
        url: 'https://open.spotify.com',
        brandLogo: 'spotify',
        actionText: '播放',
      },
    },
  },
  actions: {
    copy_text: {
      params: z.object({
        text: z.string().trim().min(1).max(500),
        successMessage: z.string().trim().max(80).optional(),
      }),
      description: 'Copy a text value (such as email, WeChat ID, or promo code) to the visitor clipboard.',
    },
    open_url: {
      params: z.object({
        url: safeLinkUrlSchema,
        title: z.string().trim().max(80).optional(),
      }),
      description: 'Navigate to a safe https://, mailto:, or internal /slug URL and record card click analytics.',
    },
  },
})

export type CardJsonSpec = Spec

export interface CardSpecValidationIssue {
  path: string
  message: string
}

export interface CardSpecValidationResult {
  valid: boolean
  spec: CardJsonSpec | null
  issues: CardSpecValidationIssue[]
}

/**
 * Normalizes a parsed JSON object before strict catalog validation so leaf elements
 * that omitted `"children": []` are gracefully repaired.
 */
export function normalizeCardJsonSpecInput(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return raw
  }

  const record = raw as Record<string, unknown>
  const elements = record.elements
  if (!elements || typeof elements !== 'object' || Array.isArray(elements)) {
    return raw
  }

  const normalizedElements: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(elements as Record<string, unknown>)) {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      const el = value as Record<string, unknown>
      normalizedElements[key] = {
        ...el,
        props: el.props && typeof el.props === 'object' && !Array.isArray(el.props) ? el.props : {},
        children: Array.isArray(el.children) ? el.children : [],
      }
    }
    else {
      normalizedElements[key] = value
    }
  }

  return {
    ...record,
    elements: normalizedElements,
  }
}

/**
 * Validates a json-render Spec against both structural integrity rules and
 * Redirector's strict Zod Catalog (safe URLs, whitelisted components, size limits).
 */
export function validateCardJsonSpec(raw: unknown): CardSpecValidationResult {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      valid: false,
      spec: null,
      issues: [{ path: '', message: 'jsonSpec 必须是包含 root 和 elements 的 JSON 对象' }],
    }
  }

  const serializedBytes = new TextEncoder().encode(JSON.stringify(raw)).byteLength
  if (serializedBytes > CARD_JSON_SPEC_MAX_BYTES) {
    return {
      valid: false,
      spec: null,
      issues: [{
        path: '',
        message: `jsonSpec 体积超出限制（最大 ${Math.round(CARD_JSON_SPEC_MAX_BYTES / 1024)} KB）`,
      }],
    }
  }

  const normalized = normalizeCardJsonSpecInput(raw)
  const elements = (normalized as { elements?: Record<string, unknown> }).elements
  if (!elements || typeof elements !== 'object' || Array.isArray(elements)) {
    return {
      valid: false,
      spec: null,
      issues: [{ path: 'elements', message: 'jsonSpec 缺少有效的 elements 映射对象' }],
    }
  }

  const elementCount = Object.keys(elements).length
  if (elementCount === 0) {
    return {
      valid: false,
      spec: null,
      issues: [{ path: 'elements', message: 'elements 不能为空，至少包含一个根组件' }],
    }
  }

  if (elementCount > CARD_JSON_SPEC_MAX_ELEMENTS) {
    return {
      valid: false,
      spec: null,
      issues: [{
        path: 'elements',
        message: `组件数量超出上限（当前 ${elementCount}，最多 ${CARD_JSON_SPEC_MAX_ELEMENTS} 个）`,
      }],
    }
  }

  const issues: CardSpecValidationIssue[] = []

  const catalogResult = cardRenderCatalog.validate(normalized)
  if (!catalogResult.success) {
    for (const issue of catalogResult.error?.issues ?? []) {
      issues.push({
        path: issue.path.map(String).join('.'),
        message: issue.message,
      })
    }
  }

  const candidateSpec = (catalogResult.success && catalogResult.data ? catalogResult.data : normalized) as Spec
  const structural = validateSpec(candidateSpec)
  for (const issue of structural.issues) {
    if (issue.severity === 'error') {
      issues.push({
        path: issue.elementKey ? `elements.${issue.elementKey}` : '',
        message: issue.message,
      })
    }
  }

  if (issues.length > 0 || !catalogResult.success || !catalogResult.data) {
    return {
      valid: false,
      spec: null,
      issues: issues.length > 0
        ? issues
        : [{ path: '', message: 'jsonSpec 未通过 Catalog Schema 校验' }],
    }
  }

  return {
    valid: true,
    spec: catalogResult.data as CardJsonSpec,
    issues: [],
  }
}

/**
 * Applies @json-render/core's autoFixSpec (repairs misplaced visible/on/repeat props,
 * ensures valid root/children references) and then runs strict Catalog validation.
 */
export function autoFixAndValidateCardJsonSpec(raw: unknown): CardSpecValidationResult & {
  fixes: string[]
} {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      ...validateCardJsonSpec(raw),
      fixes: [],
    }
  }

  const normalized = normalizeCardJsonSpecInput(raw) as Spec
  const fixed = autoFixSpec(normalized)
  const result = validateCardJsonSpec(fixed.spec)
  return {
    ...result,
    fixes: fixed.fixes,
  }
}

const BRAND_LOGO_IDS_CSV = BRAND_LOGO_LIBRARY.map(b => b.id).join(', ')

/**
 * Generates an LLM system prompt describing Redirector's safe json-render Catalog
 * (native @json-render/core JSONL patch format).
 */
export function getCardCatalogPrompt(): string {
  return cardRenderCatalog.prompt({
    customRules: [
      'Use Stack with direction="vertical" and gap="md" as the root element for bio-link aggregator cards.',
      'Start with ProfileHeader (or MediaHero for Smart Link music/media release pages) and optional SocialBar near the top, then combine ServiceList + ServiceRow, Grid (columns: 2), Section, LinkTile, LinkButton, Metric, Callout, BadgeGroup, ImageCard, ActionButton, and Divider for rich Bento or Smart Link layouts.',
      `For Smart Link music/media release pages, pair MediaHero (square cover + optional HTML5 audioUrl preview + multi-line title) with ServiceList (variant: "card") containing ServiceRow items using built-in brandLogo IDs (${BRAND_LOGO_IDS_CSV}) or custom logoUrl.`,
      'All link URLs must use https://, http://, mailto:, or internal shortlink paths starting with / (e.g. /gh). Never emit javascript: or data: URLs.',
      'All icons should use Lucide (i-lucide-*) or Simple Icons (i-simple-icons-*) class names.',
      `Keep total elements concise (under ${CARD_JSON_SPEC_MAX_ELEMENTS} elements) so static prerendered pages stay lightweight and zero-quota.`,
      'When using ActionButton, attach action bindings on the element "on.press" (for example {"action":"copy_text","params":{"text":"hello@example.com","successMessage":"已复制邮箱"}}).',
      'Optional multi-language support (0 Worker quota): built-in phrases (选择收听平台/Choose music service, Single/单曲, Album/专辑, Pre-save/预存, 播放/Play, 观看/Watch, 下载/Download) auto-translate; for custom per-element translations, include optional top-level "state": { "i18n": { "zh-CN" | "zh-TW" | "en" | "ja" | "ko": { "<elementId>": { "<textProp>": "..." } } } } (text props only; never override URLs).',
    ],
  })
}

export const CARD_SKILL_RAW_URL = 'https://raw.githubusercontent.com/shedya/Redirector/main/.agents/skills/redirector-card-json-render/SKILL.md'

export type CardAiPromptMode = 'create' | 'refine' | 'system' | 'skill'

export interface BuildCardAiPromptOptions {
  mode?: CardAiPromptMode
  userGoal?: string
  domain?: string
  slug?: string
  title?: string
  subtitle?: string
  themePreset?: string
  currentSpec?: CardJsonSpec
  currentCard?: StandardCardLike
  skillRawUrl?: string
}

const COMPACT_CATALOG_SPEC_REFERENCE = `## 受控组件白名单（仅允许使用以下 17 个组件）

### 布局容器组件（通过 children 引用子元素 key）
1. Stack: { direction?: "vertical" | "horizontal", gap?: "xs" | "sm" | "md" | "lg", align?: "start" | "center" | "end" | "stretch" }
2. Grid: { columns?: 1 | 2 | 3, gap?: "xs" | "sm" | "md" }  — Bento 宫格容器，推荐配合 LinkTile / Metric 使用
3. Section: { title?: string, subtitle?: string, variant?: "subtle" | "outline" | "accent", padding?: "sm" | "md" | "lg" }  — 带表面样式与可选标题的分组卡片
4. ServiceList: { title?: string, variant?: "card" | "glass" | "plain" }  — Smart Link 悬浮服务列表容器，子项自动带极细分隔线，推荐包裹 ServiceRow

### 内容与交互组件（叶子节点必须写 "children": []）
5. ProfileHeader: { title: string, subtitle?: string, bio?: string, avatarUrl?: string, badge?: string, align?: "center" | "left" }
6. MediaHero: { coverUrl?: string, title: string, subtitle?: string, badge?: string, audioUrl?: string, audioArtist?: string, audioTitle?: string, align?: "center" | "left" }  — Smart Link 方形封面 + 内置 HTML5 音频试听播放器（填 audioUrl 生效）+ 多行标题（支持 \\n 换行）
7. SocialBar: { items: [{ platform: "${CARD_SOCIAL_PLATFORMS.join('" | "')}", url: string, label?: string }] (1~12个), align?: "center" | "left" }
8. ServiceRow: { title: string, url: string, brandLogo?: string, logoUrl?: string, icon?: string, subtitle?: string, actionText?: string, badge?: string, highlight?: boolean }  — 横版品牌服务行（左侧横版 Logo，右侧按钮如 播放/下载/Join）
   - 内置 brandLogo ID（纯内联 SVG 浅/暗色自适应）：${BRAND_LOGO_IDS_CSV}
9. LinkButton: { title: string, url: string, subtitle?: string, icon?: string, badge?: string, highlight?: boolean }  — 全宽主推链接按钮
10. LinkTile: { title: string, url: string, description?: string, icon?: string, badge?: string, accent?: boolean }  — Bento 双列磁贴链接（适合放进 Grid columns=2）
11. Metric: { label: string, value: string, hint?: string, icon?: string }  — 数据/指标卡片（适合放进 Grid columns=2 或 3）
12. Callout: { title: string, body?: string, tone?: "info" | "success" | "warning" | "accent", icon?: string }  — 置顶公告/状态横幅
13. Text: { content: string, variant?: "heading" | "subheading" | "body" | "muted", align?: "left" | "center" | "right" }
14. BadgeGroup: { items: [{ label: string, icon?: string, tone?: "default" | "accent" }] (1~16个), align?: "left" | "center" }
15. ImageCard: { src: string, alt: string, caption?: string, href?: string, aspect?: "wide" | "square" | "auto" }
16. Divider: { label?: string }
17. ActionButton: { label: string, hint?: string, icon?: string, variant?: "solid" | "soft" | "outline" }  — 需在元素顶层写 on.press 绑定动作

### 支持的客户端动作（写在元素对象的 "on" 字段，禁止放进 "props"）
- copy_text: { "action": "copy_text", "params": { "text": "要复制的文本", "successMessage": "可选提示文案" } }
- open_url: { "action": "open_url", "params": { "url": "https://... 或 /slug", "title": "可选埋点标题" } }

## 严格校验与安全约束
1. 输出格式：只输出 **一个** 完整合法的 JSON 对象（放进 \`\`\`json 代码块，不要输出 JSONL patch，不要省略字段）。
2. 结构完整性：顶层必须是 \`{ "root": "root", "elements": { ... } }\`；每个元素都必须有 \`type\`、\`props\`、\`children\`（叶子节点写 \`"children": []\`）；\`children\` 中引用的每个 key 必须在 \`elements\` 中存在。
3. URL 安全：链接仅支持 \`https://\`、\`http://\`、\`mailto:\` 或站内短链 \`/slug\`；图片/音频 \`src\`/\`avatarUrl\`/\`coverUrl\`/\`logoUrl\`/\`audioUrl\` 仅支持 \`https://\`、\`http://\` 或 \`/\` 路径；严禁 \`javascript:\` / \`data:\`。
4. 图标规范：仅使用 \`i-lucide-*\`（如 \`i-lucide-sparkles\`、\`i-lucide-book-open\`、\`i-lucide-zap\`、\`i-lucide-copy\`、\`i-lucide-code\`、\`i-lucide-globe\`、\`i-lucide-mail\`、\`i-lucide-rocket\`、\`i-lucide-arrow-up-right\`）或 \`i-simple-icons-*\`（如 \`i-simple-icons-github\`、\`i-simple-icons-x\`、\`i-simple-icons-youtube\`、\`i-simple-icons-bilibili\`、\`i-simple-icons-telegram\`、\`i-simple-icons-discord\`、\`i-simple-icons-spotify\`、\`i-simple-icons-applemusic\`）。
5. 体积与层次：总元素数不超过 ${CARD_JSON_SPEC_MAX_ELEMENTS} 个（推荐 8~20 个）；根节点推荐 \`Stack\`（\`direction: "vertical", gap: "md"\`）。普通名片用 \`ProfileHeader\` + \`SocialBar\` + Bento 模块；Smart Link 媒体发行页用 \`MediaHero\` + \`ServiceList\`(\`ServiceRow\`) + 底部 \`Text (muted)\`，并可自由混搭 \`Callout\` / \`Metric\` / \`ActionButton\`。
6. 多语言（0 Worker 额度）：内置高频文案（如 \`选择收听平台\` / \`Choose music service\`、\`Single\` / \`单曲\`、\`Album\` / \`专辑\`、\`Pre-save\` / \`预存\`、\`播放\` / \`Play\`、\`观看\` / \`Watch\`、\`下载\` / \`Download\`）会自动按访客语言翻译为 5 种语言（\`zh-CN\` / \`zh-TW\` / \`en\` / \`ja\` / \`ko\`）；如需自定义其他文本的多语言版本，可在顶层附加可选 \`"state": { "i18n": { "<locale>": { "<elementId>": { "<textProp>": "..." } } } }\`（仅支持文本字段覆写）。`

const SPEC_SCHEMA_SKELETON = `{
  "root": "root",
  "elements": {
    "root": { "type": "Stack", "props": { "direction": "vertical", "gap": "md", "align": "stretch" }, "children": ["<child-key-1>", "<child-key-2>"] },
    "<child-key-1>": { "type": "<ComponentName>", "props": { "...": "..." }, "children": [] },
    "<child-key-2>": { "type": "<ActionComponent>", "props": { "...": "..." }, "on": { "press": { "action": "copy_text", "params": { "text": "..." } } }, "children": [] }
  }
}`

/**
 * Builds a copy-paste-ready prompt for any LLM (ChatGPT / Claude / Gemini / DeepSeek)
 * so users can generate or refine Redirector json-render cards WITHOUT connecting MCP.
 */
export function buildCardAiPrompt(options: BuildCardAiPromptOptions = {}): string {
  const mode = options.mode ?? 'create'
  const skillRawUrl = options.skillRawUrl?.trim() || CARD_SKILL_RAW_URL

  if (mode === 'skill') {
    return [
      '---',
      'name: redirector-card-json-render',
      'description: Design, generate, refine, and validate Redirector bio-link aggregator card layouts using @json-render/vue JSON specs (works with or without MCP).',
      '---',
      '',
      '# Redirector Card Layout Authoring (json-render)',
      '',
      `> Skill Raw 链接：${skillRawUrl}`,
      '',
      '为 Redirector 聚合卡片生成安全、受控的 `@json-render/vue` JSON Spec，构建时静态预渲染且 0 Worker 额度消耗。',
      '',
      COMPACT_CATALOG_SPEC_REFERENCE,
      '',
      '## 顶层 JSON 结构约定',
      '```json',
      SPEC_SCHEMA_SKELETON,
      '```',
    ].join('\n')
  }

  const lines: string[] = [
    '你是 Redirector 聚合卡片页（json-render）专业设计师与 JSON 生成器。',
    '请严格按照下方受控组件 Catalog 生成可直接粘贴到 Redirector 后台「自由布局 (JSON)」编辑器的单个合法 JSON Spec。',
    '',
    `> 完整 Skill Raw 规范链接（若支持联网可优先读取最新版本）：${skillRawUrl}`,
    '',
    COMPACT_CATALOG_SPEC_REFERENCE,
  ]

  if (mode !== 'refine') {
    lines.push(
      '',
      '## 顶层 JSON 结构约定',
      '```json',
      SPEC_SCHEMA_SKELETON,
      '```',
    )
  }

  if (mode === 'system') {
    lines.push(
      '',
      '## 对话工作方式',
      '当用户描述想要的个人主页、媒体发行页 (Smart Link)、品牌导航页或 Bento 聚合名片时，请直接输出一个合法的 ```json 代码块（符合上述 Catalog 与全部校验规则），不要夹杂非法组件名、注释或尾随逗号，以便用户一键粘贴生效。',
    )
    return lines.join('\n')
  }

  const contextLines: string[] = []
  if (options.domain) contextLines.push(`- 所属域名：${options.domain}`)
  if (options.slug) contextLines.push(`- 页面路径：/${options.slug}`)
  if (options.title) contextLines.push(`- 卡片标题：${options.title}`)
  if (options.subtitle) contextLines.push(`- 副标题 / Handle：${options.subtitle}`)
  if (options.themePreset) contextLines.push(`- 当前主题预设：${options.themePreset}（组件会自动继承主题配色，无需写样式）`)

  if (contextLines.length > 0) {
    lines.push('', '## 当前卡片上下文', ...contextLines)
  }

  if (mode === 'refine') {
    const baseSpec = options.currentSpec
      ?? (options.currentCard ? cardToJsonRenderSpec(options.currentCard) : undefined)
    if (baseSpec) {
      lines.push(
        '',
        '## 当前已有 JSON Spec（请在此基础上迭代优化）',
        '```json',
        JSON.stringify(baseSpec, null, 2),
        '```',
      )
    }

    lines.push(
      '',
      '## 修改要求',
      options.userGoal?.trim()
        ? options.userGoal.trim()
        : '[请在这里描述你想如何调整版式、增删模块、改写文案或优化视觉层次]',
      '',
      '请直接输出修改后的**完整** JSON Spec（单个 ```json 代码块，不要只输出 diff），确保所有引用 key 完整且通过校验。',
    )
    return lines.join('\n')
  }

  // mode === 'create'
  lines.push(
    '',
    '## 生成需求',
    options.userGoal?.trim()
      ? options.userGoal.trim()
      : '[请在这里描述你的身份/品牌、核心链接、联系方式（如邮箱/微信号一键复制）以及想要的风格]',
    '',
    '请直接输出一个完整的 ```json 代码块，不要附加多余解释。',
  )
  return lines.join('\n')
}

export type ParsedAiSpecFormat = 'json' | 'markdown-json' | 'jsonl-patch' | 'unknown'

export interface ParseAiCardSpecResult extends CardSpecValidationResult {
  fixes: string[]
  sourceFormat: ParsedAiSpecFormat
}

function tryExtractBalancedJsonObject(text: string): string | null {
  const start = text.indexOf('{')
  if (start === -1) return null
  let depth = 0
  let inString = false
  let escaped = false
  for (let i = start; i < text.length; i++) {
    const ch = text[i]
    if (inString) {
      if (escaped) {
        escaped = false
      }
      else if (ch === '\\') {
        escaped = true
      }
      else if (ch === '"') {
        inString = false
      }
      continue
    }
    if (ch === '"') {
      inString = true
    }
    else if (ch === '{') {
      depth++
    }
    else if (ch === '}') {
      depth--
      if (depth === 0) {
        return text.slice(start, i + 1)
      }
    }
  }
  return null
}

function unwrapSpecContainer(parsed: unknown): unknown {
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    const obj = parsed as Record<string, unknown>
    if (!('root' in obj) && obj.jsonSpec && typeof obj.jsonSpec === 'object') {
      return obj.jsonSpec
    }
    if (!('root' in obj) && obj.spec && typeof obj.spec === 'object') {
      return obj.spec
    }
  }
  return parsed
}

function isLikelyJsonlPatchStream(text: string): boolean {
  const lines = text
    .split('\n')
    .map(l => l.trim())
    .filter(l => l.startsWith('{') && l.endsWith('}'))
  if (lines.length === 0) return false
  return lines.some(line => /"op"\s*:\s*"(?:add|replace|remove|move|copy|test)"/.test(line) && /"path"\s*:/.test(line))
}

/**
 * Smartly parses AI output pasted by the user (without MCP):
 * - Plain JSON spec object
 * - Markdown fenced ```json ... ``` blocks (even with surrounding prose)
 * - RFC 6902 JSONL patch streams (compiled via @json-render/core compileSpecStream)
 * Then runs autoFixSpec and strict Catalog validation.
 */
export function parseAiCardSpecOutput(
  rawText: string,
  baseSpec?: CardJsonSpec,
): ParseAiCardSpecResult {
  const trimmed = rawText.trim()
  if (!trimmed) {
    return {
      valid: false,
      spec: null,
      issues: [{ path: '', message: '粘贴内容为空' }],
      fixes: [],
      sourceFormat: 'unknown',
    }
  }

  // 1. Direct JSON object parse
  try {
    const parsed = unwrapSpecContainer(JSON.parse(trimmed))
    const checked = autoFixAndValidateCardJsonSpec(parsed)
    return { ...checked, sourceFormat: 'json' }
  }
  catch {
    // Fall through to markdown / JSONL / balanced object extraction
  }

  // 2. Extract fenced code blocks (```json ... ```, ```jsonl ... ```, or plain ``` ... ```)
  const fenceMatches = Array.from(trimmed.matchAll(/```(?:json|jsonl|jsonc)?\s*\n([\s\S]*?)```/gi))
  for (const match of fenceMatches) {
    const block = match[1]?.trim()
    if (!block) continue
    try {
      const parsed = unwrapSpecContainer(JSON.parse(block))
      const checked = autoFixAndValidateCardJsonSpec(parsed)
      return { ...checked, sourceFormat: 'markdown-json' }
    }
    catch {
      if (isLikelyJsonlPatchStream(block)) {
        const compiled = compileSpecStream(
          block,
          baseSpec ? (JSON.parse(JSON.stringify(baseSpec)) as Record<string, unknown>) : undefined,
        )
        const checked = autoFixAndValidateCardJsonSpec(compiled)
        return { ...checked, sourceFormat: 'jsonl-patch' }
      }
    }
  }

  // 3. Raw RFC 6902 JSONL patch stream
  if (isLikelyJsonlPatchStream(trimmed)) {
    const compiled = compileSpecStream(
      trimmed,
      baseSpec ? (JSON.parse(JSON.stringify(baseSpec)) as Record<string, unknown>) : undefined,
    )
    const checked = autoFixAndValidateCardJsonSpec(compiled)
    return { ...checked, sourceFormat: 'jsonl-patch' }
  }

  // 4. Balanced JSON object embedded in prose
  const extracted = tryExtractBalancedJsonObject(trimmed)
  if (extracted) {
    try {
      const parsed = unwrapSpecContainer(JSON.parse(extracted))
      const checked = autoFixAndValidateCardJsonSpec(parsed)
      return { ...checked, sourceFormat: 'markdown-json' }
    }
    catch {
      // Fall through to error
    }
  }

  return {
    valid: false,
    spec: null,
    issues: [{ path: '', message: '未能识别合法的 JSON Spec 或 JSONL Patch，请确认粘贴了 AI 输出的 JSON 内容' }],
    fixes: [],
    sourceFormat: 'unknown',
  }
}

export interface CardCatalogComponentDoc {
  name: string
  description: string
  hasChildren: boolean
  example: Record<string, unknown>
}

export const CARD_CATALOG_REFERENCE: {
  components: CardCatalogComponentDoc[]
  actions: Array<{ name: string, description: string }>
} = {
  components: Object.entries(cardRenderCatalog.data.components).map(([name, def]) => ({
    name,
    description: def.description ?? '',
    hasChildren: Array.isArray(def.slots) && def.slots.length > 0,
    example: (def.example ?? {}) as Record<string, unknown>,
  })),
  actions: Object.entries(cardRenderCatalog.data.actions ?? {}).map(([name, def]) => ({
    name,
    description: def.description ?? '',
  })),
}

export interface StandardCardLike {
  title: string
  subtitle?: string
  bio?: string
  avatarUrl?: string
  badge?: string
  audioPreview?: {
    url?: string
    title?: string
    artist?: string
  }
  theme?: {
    layout?: string
  }
  socials?: Array<{
    platform: CardCatalogSocialPlatform
    url: string
    label?: string
  }>
  links?: Array<{
    id: string
    title: string
    subtitle?: string
    url: string
    icon?: string
    brandLogo?: string
    logoUrl?: string
    actionText?: string
    badge?: string
    highlight?: boolean
    enabled?: boolean
  }>
  footerText?: string
}

/**
 * Converts a standard Redirector card configuration into an equivalent json-render Spec
 * so users can seamlessly upgrade any existing card (standard or Smart Link) to freeform layout.
 */
export function cardToJsonRenderSpec(card: StandardCardLike): CardJsonSpec {
  const isSmartLink = card.theme?.layout === 'smartlink'
    || Boolean(card.audioPreview?.url?.trim())
    || (card.links ?? []).some(l => Boolean(l.brandLogo?.trim()))

  const rootChildren: string[] = [isSmartLink ? 'hero' : 'profile']
  const elements: Spec['elements'] = {
    root: {
      type: 'Stack',
      props: { direction: 'vertical', gap: 'md', align: 'stretch' },
      children: rootChildren,
    },
  }

  if (isSmartLink) {
    elements.hero = {
      type: 'MediaHero',
      props: {
        coverUrl: card.avatarUrl?.trim() || undefined,
        title: card.title?.trim() || '未命名发行页',
        subtitle: card.subtitle?.trim() || null,
        badge: card.badge?.trim() || null,
        audioUrl: card.audioPreview?.url?.trim() || undefined,
        audioArtist: card.audioPreview?.artist?.trim() || null,
        audioTitle: card.audioPreview?.title?.trim() || null,
        align: 'center',
      },
      children: [],
    }
  }
  else {
    elements.profile = {
      type: 'ProfileHeader',
      props: {
        title: card.title?.trim() || '我的聚合页',
        subtitle: card.subtitle?.trim() || null,
        bio: card.bio?.trim() || null,
        avatarUrl: card.avatarUrl?.trim() || undefined,
        badge: card.badge?.trim() || null,
        align: 'center',
      },
      children: [],
    }
  }

  const socials = (card.socials ?? []).filter(s => s.url?.trim())
  if (socials.length > 0) {
    rootChildren.push('socials')
    elements.socials = {
      type: 'SocialBar',
      props: {
        align: 'center',
        items: socials.slice(0, 12).map(s => ({
          platform: s.platform,
          url: s.url,
          label: s.label?.trim() || null,
        })),
      },
      children: [],
    }
  }

  const enabledLinks = (card.links ?? []).filter(l => l.enabled !== false && l.url?.trim() && l.title?.trim())
  if (enabledLinks.length > 0) {
    const linkIds: string[] = []
    enabledLinks.slice(0, 30).forEach((link, idx) => {
      const key = isSmartLink ? `service-${idx + 1}` : `link-${idx + 1}`
      linkIds.push(key)
      if (isSmartLink) {
        elements[key] = {
          type: 'ServiceRow',
          props: {
            title: link.title,
            url: link.url,
            brandLogo: link.brandLogo?.trim() || null,
            logoUrl: link.logoUrl?.trim() || undefined,
            icon: link.icon?.trim() || 'i-lucide-music',
            subtitle: link.subtitle?.trim() || null,
            actionText: link.actionText?.trim() || null,
            badge: link.badge?.trim() || null,
            highlight: Boolean(link.highlight),
          },
          children: [],
        }
      }
      else {
        elements[key] = {
          type: 'LinkButton',
          props: {
            title: link.title,
            subtitle: link.subtitle?.trim() || null,
            url: link.url,
            icon: link.icon?.trim() || 'i-lucide-arrow-up-right',
            badge: link.badge?.trim() || null,
            highlight: Boolean(link.highlight),
          },
          children: [],
        }
      }
    })

    if (isSmartLink) {
      rootChildren.push('services')
      elements.services = {
        type: 'ServiceList',
        props: { variant: 'card' },
        children: linkIds,
      }
    }
    else {
      rootChildren.push('links-stack')
      elements['links-stack'] = {
        type: 'Stack',
        props: { direction: 'vertical', gap: 'sm', align: 'stretch' },
        children: linkIds,
      }
    }
  }

  if (card.footerText?.trim()) {
    rootChildren.push('footer')
    elements.footer = {
      type: 'Text',
      props: {
        content: card.footerText.trim(),
        variant: 'muted',
        align: 'center',
      },
      children: [],
    }
  }

  return {
    root: 'root',
    elements,
  }
}

export interface CardJsonPreset {
  id: string
  name: string
  description: string
  icon: string
  recommendedTheme?: {
    preset?: 'minimal' | 'glass' | 'midnight' | 'sunset' | 'forest' | 'ocean'
    backgroundType?: 'preset' | 'cover-blur'
    surfaceStyle?: 'default' | 'frameless' | 'glass' | 'solid'
    cardMaxWidth?: 'sm' | 'md' | 'lg' | 'xl'
  }
  build: (context?: { title?: string, subtitle?: string, domain?: string, avatarUrl?: string, currentCard?: StandardCardLike }) => CardJsonSpec
}

export const CARD_JSON_PRESETS: readonly CardJsonPreset[] = [
  {
    id: 'bento-creator',
    name: 'Bento 创作者主页',
    description: '头像 + 社媒栏 + 双列指标卡 + Bento 宫格链接 + 主推按钮',
    icon: 'i-lucide-layout-grid',
    build: (ctx) => ({
      root: 'root',
      elements: {
        root: {
          type: 'Stack',
          props: { direction: 'vertical', gap: 'md', align: 'stretch' },
          children: ['profile', 'socials', 'stats-grid', 'notice', 'bento-grid', 'featured-links', 'copy-contact', 'footer'],
        },
        profile: {
          type: 'ProfileHeader',
          props: {
            title: ctx?.title?.trim() || 'Creator Studio',
            subtitle: ctx?.subtitle?.trim() || (ctx?.domain ? `@${ctx.domain}` : '@creator'),
            badge: 'Official',
            bio: '设计、开源与 Cloudflare 边缘工程实践。所有页面静态预渲染，零 Worker 额度消耗。',
            align: 'center',
          },
          children: [],
        },
        socials: {
          type: 'SocialBar',
          props: {
            align: 'center',
            items: [
              { platform: 'github', url: 'https://github.com/shedya/Redirector', label: 'GitHub' },
              { platform: 'x', url: 'https://x.com', label: 'X' },
              { platform: 'youtube', url: 'https://youtube.com', label: 'YouTube' },
              { platform: 'email', url: 'mailto:hello@example.com', label: 'Email' },
            ],
          },
          children: [],
        },
        'stats-grid': {
          type: 'Grid',
          props: { columns: 2, gap: 'sm' },
          children: ['metric-1', 'metric-2'],
        },
        'metric-1': {
          type: 'Metric',
          props: { label: '边缘节点响应', value: '< 15ms', hint: '纯静态 Assets 加速', icon: 'i-lucide-zap' },
          children: [],
        },
        'metric-2': {
          type: 'Metric',
          props: { label: '开源项目', value: '12+', hint: 'MIT License', icon: 'i-lucide-code' },
          children: [],
        },
        notice: {
          type: 'Callout',
          props: {
            title: '最新动态 · Redirector + json-render',
            body: '支持 Bento 网格、指标卡与一键复制动作，由受控 JSON Catalog 驱动。',
            tone: 'accent',
            icon: 'i-lucide-sparkles',
          },
          children: [],
        },
        'bento-grid': {
          type: 'Grid',
          props: { columns: 2, gap: 'sm' },
          children: ['tile-docs', 'tile-blog'],
        },
        'tile-docs': {
          type: 'LinkTile',
          props: {
            title: '文档中心',
            description: '快速部署与架构说明',
            url: 'https://github.com/shedya/Redirector#readme',
            icon: 'i-lucide-book-open',
            badge: 'GUIDE',
          },
          children: [],
        },
        'tile-blog': {
          type: 'LinkTile',
          props: {
            title: '短链直达',
            description: '站内零延迟边缘跳转',
            url: '/gh',
            icon: 'i-lucide-arrow-up-right',
            accent: true,
          },
          children: [],
        },
        'featured-links': {
          type: 'Stack',
          props: { direction: 'vertical', gap: 'sm', align: 'stretch' },
          children: ['primary-cta'],
        },
        'primary-cta': {
          type: 'LinkButton',
          props: {
            title: '访问 GitHub 仓库',
            subtitle: '一键部署到 Cloudflare Workers',
            url: 'https://github.com/shedya/Redirector',
            icon: 'i-simple-icons-github',
            badge: 'STAR',
            highlight: true,
          },
          children: [],
        },
        'copy-contact': {
          type: 'ActionButton',
          props: {
            label: '一键复制商务联系邮箱',
            hint: 'hello@example.com',
            icon: 'i-lucide-copy',
            variant: 'soft',
          },
          on: {
            press: {
              action: 'copy_text',
              params: {
                text: 'hello@example.com',
                successMessage: '已复制邮箱地址',
              },
            },
          },
          children: [],
        },
        footer: {
          type: 'Text',
          props: {
            content: ctx?.domain ? `Powered by ${ctx.domain} · json-render` : 'Powered by Redirector · json-render',
            variant: 'muted',
            align: 'center',
          },
          children: [],
        },
      },
    }),
  },
  {
    id: 'product-launch',
    name: '产品发布 / 活动落地页',
    description: '公告横幅 + 产品标题 + 技术标签 + 主推行动按钮 + 资源分区',
    icon: 'i-lucide-rocket',
    build: (ctx) => ({
      root: 'root',
      elements: {
        root: {
          type: 'Stack',
          props: { direction: 'vertical', gap: 'md', align: 'stretch' },
          children: ['launch-banner', 'hero', 'tags', 'cta-primary', 'resources-section', 'footer'],
        },
        'launch-banner': {
          type: 'Callout',
          props: {
            title: 'v2.0 正式上线',
            body: '全新边缘短链与 json-render 自由排版引擎现已开放。',
            tone: 'success',
            icon: 'i-lucide-rocket',
          },
          children: [],
        },
        hero: {
          type: 'ProfileHeader',
          props: {
            title: ctx?.title?.trim() || 'Redirector Edge',
            subtitle: ctx?.subtitle?.trim() || 'Zero-Quota Edge Shortlink & Bio Platform',
            badge: 'NEW',
            bio: '用 Cloudflare Workers Static Assets 承载全球高速跳转与高转化聚合卡片。',
            align: 'center',
          },
          children: [],
        },
        tags: {
          type: 'BadgeGroup',
          props: {
            align: 'center',
            items: [
              { label: 'Nuxt 4.7', tone: 'accent' },
              { label: 'Cloudflare Workers' },
              { label: 'WebMCP' },
              { label: 'json-render' },
            ],
          },
          children: [],
        },
        'cta-primary': {
          type: 'LinkButton',
          props: {
            title: '立即免费开始使用',
            subtitle: '支持 Cloudflare 一键部署，零必填环境变量',
            url: 'https://github.com/shedya/Redirector',
            icon: 'i-lucide-sparkles',
            badge: 'FREE',
            highlight: true,
          },
          children: [],
        },
        'resources-section': {
          type: 'Section',
          props: {
            title: '核心资源入口',
            subtitle: '按需直达文档、社区与源码',
            variant: 'subtle',
            padding: 'md',
          },
          children: ['resources-grid'],
        },
        'resources-grid': {
          type: 'Grid',
          props: { columns: 2, gap: 'sm' },
          children: ['res-1', 'res-2'],
        },
        'res-1': {
          type: 'LinkTile',
          props: {
            title: '查看源码',
            description: 'GitHub 开源仓库',
            url: 'https://github.com/shedya/Redirector',
            icon: 'i-simple-icons-github',
          },
          children: [],
        },
        'res-2': {
          type: 'LinkTile',
          props: {
            title: '技术文档',
            description: '架构与自定义指南',
            url: 'https://nuxt.com',
            icon: 'i-lucide-book-open',
          },
          children: [],
        },
        footer: {
          type: 'Text',
          props: {
            content: 'Static SSG · Zero Worker Quota',
            variant: 'muted',
            align: 'center',
          },
          children: [],
        },
      },
    }),
  },
  {
    id: 'developer-hub',
    name: '极客开发者名片',
    description: '左对齐简介 + 技能标签 + 三列数据条 + 分区项目导航',
    icon: 'i-lucide-terminal',
    build: (ctx) => ({
      root: 'root',
      elements: {
        root: {
          type: 'Stack',
          props: { direction: 'vertical', gap: 'md', align: 'stretch' },
          children: ['profile', 'skills', 'metrics', 'divider-projects', 'projects-section', 'divider-connect', 'socials'],
        },
        profile: {
          type: 'ProfileHeader',
          props: {
            title: ctx?.title?.trim() || 'Alex Chen',
            subtitle: ctx?.subtitle?.trim() || 'Full-Stack & Edge Engineer',
            badge: 'Available',
            bio: '专注 Vue / Nuxt、TypeScript 与边缘计算基础设施。',
            align: 'left',
          },
          children: [],
        },
        skills: {
          type: 'BadgeGroup',
          props: {
            align: 'left',
            items: [
              { label: 'TypeScript', tone: 'accent' },
              { label: 'Vue 3 / Nuxt 4' },
              { label: 'Cloudflare D1' },
              { label: 'AI / MCP' },
            ],
          },
          children: [],
        },
        metrics: {
          type: 'Grid',
          props: { columns: 3, gap: 'xs' },
          children: ['m-exp', 'm-oss', 'm-tz'],
        },
        'm-exp': {
          type: 'Metric',
          props: { label: '经验', value: '8 年' },
          children: [],
        },
        'm-oss': {
          type: 'Metric',
          props: { label: 'Stars', value: '2.4k' },
          children: [],
        },
        'm-tz': {
          type: 'Metric',
          props: { label: '时区', value: 'UTC+8' },
          children: [],
        },
        'divider-projects': {
          type: 'Divider',
          props: { label: '精选项目' },
          children: [],
        },
        'projects-section': {
          type: 'Section',
          props: { variant: 'outline', padding: 'sm' },
          children: ['projects-stack'],
        },
        'projects-stack': {
          type: 'Stack',
          props: { direction: 'vertical', gap: 'sm', align: 'stretch' },
          children: ['proj-1', 'proj-2'],
        },
        'proj-1': {
          type: 'LinkButton',
          props: {
            title: 'Redirector',
            subtitle: '多域名零额度边缘短链与聚合页平台',
            url: 'https://github.com/shedya/Redirector',
            icon: 'i-simple-icons-github',
            highlight: true,
          },
          children: [],
        },
        'proj-2': {
          type: 'LinkButton',
          props: {
            title: '技术专栏 & 笔记',
            subtitle: '关于边缘网络、SSG 与 WebMCP 的深度文章',
            url: 'https://nuxt.com/blog',
            icon: 'i-lucide-book-open',
          },
          children: [],
        },
        'divider-connect': {
          type: 'Divider',
          props: { label: '联系我' },
          children: [],
        },
        socials: {
          type: 'SocialBar',
          props: {
            align: 'center',
            items: [
              { platform: 'github', url: 'https://github.com', label: 'GitHub' },
              { platform: 'x', url: 'https://x.com', label: 'X' },
              { platform: 'telegram', url: 'https://t.me', label: 'Telegram' },
              { platform: 'email', url: 'mailto:dev@example.com', label: 'Email' },
            ],
          },
          children: [],
        },
      },
    }),
  },
  {
    id: 'smartlink-release',
    name: '媒体发行页 (Smart Link)',
    description: '封面高斯模糊 + 音频试听 + 横版品牌服务列表（可自由混搭 Bento）',
    icon: 'i-lucide-disc-3',
    recommendedTheme: {
      preset: 'minimal',
      backgroundType: 'cover-blur',
      surfaceStyle: 'frameless',
      cardMaxWidth: 'sm',
    },
    build: (ctx) => {
      const existingLinks = (ctx?.currentCard?.links ?? []).filter(l => l.enabled !== false && l.url?.trim() && l.title?.trim())
      if (ctx?.currentCard && existingLinks.length > 0) {
        return cardToJsonRenderSpec({
          ...ctx.currentCard,
          theme: { layout: 'smartlink' },
        })
      }

      const starterBrands = BRAND_LOGO_LIBRARY.filter(b => b.category === 'music' || b.id === 'youtube').slice(0, 7)
      const serviceIds: string[] = []
      const elements: Spec['elements'] = {
        root: {
          type: 'Stack',
          props: { direction: 'vertical', gap: 'md', align: 'stretch' },
          children: ['hero', 'services', 'footer'],
        },
        hero: {
          type: 'MediaHero',
          props: {
            coverUrl: ctx?.avatarUrl?.trim() || ctx?.currentCard?.avatarUrl?.trim() || undefined,
            title: ctx?.title?.trim() && ctx.title.trim() !== '新聚合卡片'
              ? ctx.title.trim()
              : '未命名发行页',
            subtitle: ctx?.subtitle?.trim() && !ctx.subtitle.trim().startsWith('@')
              ? ctx.subtitle.trim()
              : '选择收听平台',
            align: 'center',
          },
          children: [],
        },
        services: {
          type: 'ServiceList',
          props: { variant: 'card' },
          children: serviceIds,
        },
        footer: {
          type: 'Text',
          props: {
            content: ctx?.currentCard?.footerText?.trim() || (ctx?.domain ? `Powered by ${ctx.domain}` : 'Powered by Redirector'),
            variant: 'muted',
            align: 'center',
          },
          children: [],
        },
      }

      starterBrands.forEach((brand, idx) => {
        const key = `service-${idx + 1}`
        serviceIds.push(key)
        elements[key] = {
          type: 'ServiceRow',
          props: {
            title: brand.label,
            url: brand.defaultUrl,
            brandLogo: brand.id,
            actionText: brand.defaultActionText,
          },
          children: [],
        }
      })

      return {
        root: 'root',
        elements,
      }
    },
  },
]

/**
 * Extracts the first MediaHero coverUrl from a json-render Spec so `cover-blur`
 * backgrounds automatically derive from MediaHero artwork even if card.avatarUrl is empty.
 */
export function extractMediaHeroCoverUrl(spec: CardJsonSpec | undefined): string | null {
  if (!spec?.elements) return null
  for (const el of Object.values(spec.elements)) {
    if (el.type === 'MediaHero' && el.props && typeof el.props === 'object') {
      const cover = (el.props as Record<string, unknown>).coverUrl
      if (typeof cover === 'string' && cover.trim()) {
        return cover.trim()
      }
    }
  }
  return null
}

/**
 * Extracts clickable links and social handles from a json-render Spec so public
 * WebMCP tools (`get_card_links`) can read structured link info even in freeform mode.
 */
export function extractLinksFromJsonSpec(spec: CardJsonSpec | undefined): {
  socials: Array<{ platform: string, label: string, url: string }>
  links: Array<{ title: string, subtitle?: string, url: string, badge?: string, highlight?: boolean }>
} {
  if (!spec?.elements) {
    return { socials: [], links: [] }
  }

  const socials: Array<{ platform: string, label: string, url: string }> = []
  const links: Array<{ title: string, subtitle?: string, url: string, badge?: string, highlight?: boolean }> = []

  for (const el of Object.values(spec.elements)) {
    const props = (el.props ?? {}) as Record<string, unknown>

    if (el.type === 'SocialBar' && Array.isArray(props.items)) {
      for (const item of props.items) {
        if (item && typeof item === 'object') {
          const s = item as Record<string, unknown>
          if (typeof s.platform === 'string' && typeof s.url === 'string') {
            socials.push({
              platform: s.platform,
              label: typeof s.label === 'string' && s.label ? s.label : s.platform,
              url: s.url,
            })
          }
        }
      }
    }
    else if ((el.type === 'LinkButton' || el.type === 'ServiceRow') && typeof props.title === 'string' && typeof props.url === 'string') {
      links.push({
        title: props.title,
        subtitle: typeof props.subtitle === 'string' && props.subtitle ? props.subtitle : undefined,
        url: props.url,
        badge: typeof props.badge === 'string' && props.badge ? props.badge : undefined,
        highlight: Boolean(props.highlight) || undefined,
      })
    }
    else if (el.type === 'LinkTile' && typeof props.title === 'string' && typeof props.url === 'string') {
      links.push({
        title: props.title,
        subtitle: typeof props.description === 'string' && props.description ? props.description : undefined,
        url: props.url,
        badge: typeof props.badge === 'string' && props.badge ? props.badge : undefined,
        highlight: Boolean(props.accent) || undefined,
      })
    }
    else if (el.type === 'ImageCard' && typeof props.href === 'string' && props.href) {
      links.push({
        title: (typeof props.caption === 'string' && props.caption) || (typeof props.alt === 'string' ? props.alt : 'Image Link'),
        url: props.href,
      })
    }
  }

  return {
    socials: socials.slice(0, 12),
    links: links.slice(0, 30),
  }
}
