---
name: redirector-card-json-render
description: Design, generate, refine, and validate Redirector bio-link aggregator and Smart Link media release card layouts using @json-render/vue JSON specs (works with or without MCP). Use when the user asks to create, redesign, or troubleshoot a Redirector link-in-bio / Bento / Smart Link card page, convert a standard card to json-render, or output copy-pasteable card JSON.
---

# Redirector Card Layout Authoring (`json-render`)

Generate safe, catalog-constrained `@json-render/vue` JSON specs for Redirector's static SSG bio-link aggregator and Smart Link media release cards. Every rendered card inherits the active Redirector theme (`minimal`, `glass`, `midnight`, `sunset`, `forest`, `ocean`), background mode (`preset`, `cover-blur`, `solid`, `gradient`, `image`), surface style (`default`, `solid`, `glass`, `outline`, `frameless`), button radius (`rounded`, `pill`, `sharp`), and custom accent color while preserving **0 public Cloudflare Worker quota**.

## Workflow

1. **Understand the brief**: Identify whether the user wants a creator/brand Bento card, a Smart Link media/music release page, a product launch page, or a hybrid of both.
2. **Choose a layout blueprint**:
   - **Smart Link Media Release**: `MediaHero` (square cover + optional HTML5 `audioUrl` preview + multi-line title) -> `ServiceList` (`variant: "card"`) containing `ServiceRow` items with built-in `brandLogo` SVGs or custom `logoUrl` -> optional Bento modules (`Callout`, `Grid`, `ActionButton`) -> `Text` (`muted` footer). Pairs best with `backgroundType: "cover-blur"` and `surfaceStyle: "frameless"`.
   - **Bento Creator**: `ProfileHeader` -> `SocialBar` -> 2-column `Grid` (`Metric` + `Metric`) -> `Callout` -> 2-column `Grid` (`LinkTile` x2–4) -> `Stack` (`LinkButton` primary CTA) -> `ActionButton` (`copy_text`) -> `Text` (`muted` footer).
   - **Product Launch**: `Callout` (`success`/`accent`) -> `ProfileHeader` -> `BadgeGroup` -> `LinkButton` (`highlight: true`) -> `Section` wrapping 2-column `LinkTile` `Grid` -> `Text` footer.
   - **Developer Card**: Left-aligned `ProfileHeader` -> `BadgeGroup` -> 3-column `Metric` `Grid` -> `Divider` -> `Section` with `LinkButton` list -> `Divider` -> `SocialBar`.
3. **Output a single valid JSON object**:
   - **Without MCP (default for chat / copy-paste)**: Output **one** complete JSON object inside a single ` ```json ` fenced code block (no comments, no trailing commas, no RFC 6902 JSONL patches unless explicitly requested) so the user can paste it directly into **Admin -> 聚合卡片页编辑 -> 自由布局 (JSON) -> 智能粘贴 AI 结果**.
   - **With Redirector Remote MCP (`/api/mcp`) connected**: Call `upsert_card` with `renderMode: "json-render"` and the generated `jsonSpec` object.
   - **When editing an existing card**: Preserve untouched elements/URLs and output the full updated JSON spec (not a partial diff).

## Allowed Component Catalog (17 Components)

Only use components from this exact whitelist. Unknown component names or raw HTML are rejected.

### Layout Containers (`children` references child element keys)

| Component | Props | Notes |
| --- | --- | --- |
| `Stack` | `direction?: "vertical" \| "horizontal"`, `gap?: "xs" \| "sm" \| "md" \| "lg"`, `align?: "start" \| "center" \| "end" \| "stretch"` | Recommended root component (`direction: "vertical", gap: "md", align: "stretch"`). |
| `Grid` | `columns?: 1 \| 2 \| 3`, `gap?: "xs" \| "sm" \| "md"` | Responsive Bento grid; best for `LinkTile`, `Metric`, or `ImageCard`. |
| `Section` | `title?: string`, `subtitle?: string`, `variant?: "subtle" \| "outline" \| "accent"`, `padding?: "sm" \| "md" \| "lg"` | Grouped card container with optional header. |
| `ServiceList` | `title?: string`, `variant?: "card" \| "glass" \| "plain"` | Unified floating list card with hairline dividers between `ServiceRow` items. |

### Content & Interactive Leaf Components (MUST include `"children": []`)

| Component | Props | Notes |
| --- | --- | --- |
| `ProfileHeader` | `title` (1–80, required), `subtitle?` (<=120), `bio?` (<=400), `avatarUrl?` (safe image URL), `badge?` (<=32), `align?: "center" \| "left"` | Auto-renders initials when `avatarUrl` is omitted. |
| `MediaHero` | `coverUrl?` (safe image URL), `title` (1–160, required, supports `\n`), `subtitle?` (<=120), `badge?` (<=32), `audioUrl?` (safe media URL), `audioArtist?` (<=80), `audioTitle?` (<=120), `align?: "center" \| "left"` | Square release artwork with optional built-in HTML5 audio preview player (play/pause, progress bar, live timer). When `coverUrl` is set, the page automatically generates a full-screen blurred atmospheric backdrop. |
| `SocialBar` | `items` (1–12 items of `{ platform, url, label? }`), `align?: "center" \| "left"` | Allowed platforms: `github`, `x`, `youtube`, `bilibili`, `telegram`, `discord`, `instagram`, `tiktok`, `linkedin`, `email`, `website`, `wechat`. |
| `ServiceRow` | `title` (1–80, required), `url` (required), `brandLogo?` (<=48), `logoUrl?` (safe image URL), `icon?`, `subtitle?` (<=120), `actionText?` (<=24), `badge?` (<=24), `highlight?: boolean` | Horizontal platform row with `logoUrl` > built-in `brandLogo` SVG > `icon` + `title` on the left and a CTA button (`actionText`) on the right. |
| `LinkButton` | `title` (1–80, required), `url` (required), `subtitle?` (<=140), `icon?`, `badge?` (<=24), `highlight?: boolean` | Full-width bio-link button; fires `card_link_click` analytics automatically. |
| `LinkTile` | `title` (1–60, required), `url` (required), `description?` (<=120), `icon?`, `badge?` (<=24), `accent?: boolean` | Compact Bento tile best placed inside `Grid` (`columns: 2`). |
| `Metric` | `label` (1–40, required), `value` (1–32, required), `hint?` (<=60), `icon?` | KPI / status tile for `Grid` (`columns: 2` or `3`). |
| `Callout` | `title` (1–80, required), `body?` (<=280), `tone?: "info" \| "success" \| "warning" \| "accent"`, `icon?` | Highlighted announcement or availability banner. |
| `Text` | `content` (1–500, required), `variant?: "heading" \| "subheading" \| "body" \| "muted"`, `align?: "left" \| "center" \| "right"` | Headings, body paragraphs, or muted footer captions. |
| `BadgeGroup` | `items` (1–16 items of `{ label, icon?, tone?: "default" \| "accent" }`), `align?: "left" \| "center"` | Wrapping row of skills, topics, or status pills. |
| `ImageCard` | `src` (safe image URL, required), `alt` (1–120, required), `caption?` (<=160), `href?` (safe link URL), `aspect?: "wide" \| "square" \| "auto"` | Showcase image card with optional link. |
| `Divider` | `label?` (<=40) | Horizontal separator with optional uppercase label. |
| `ActionButton` | `label` (1–64, required), `hint?` (<=100), `icon?`, `variant?: "solid" \| "soft" \| "outline"` | Triggers a client action via top-level `on.press` (never inside `props`). |

### Built-in Horizontal Brand Wordmark IDs (`ServiceRow.props.brandLogo`)

All built-in wordmarks render as inline light/dark-adaptive SVGs with zero external requests:

- Streaming & Media: `apple-music`, `itunes-store`, `spotify`, `youtube`, `youtube-music`, `tidal`, `amazon-music`, `deezer`, `soundcloud`, `netease-music`, `qq-music`, `bilibili`
- General & Engagement: `listen`, `newsletter`

If a platform is not listed above, pass a custom `logoUrl` (highest priority) or omit `brandLogo` and set `icon` + `title`.

## Multi-Language (`state.i18n`, Zero Worker Quota)

Built-in Smart Link phrases (`选择收听平台` / `Choose music service`, `Single` / `单曲`, `Album` / `专辑`, `Pre-save` / `预存`, `Official Release`, `Music Video`, `播放` / `Play`, `观看` / `Watch`, `下载` / `Download`, `Listen`, `Join`) automatically adapt to the visitor's browser language across `zh-CN`, `zh-TW`, `en`, `ja`, and `ko`.

To provide custom localized copy for any element, add an optional top-level `state.i18n` map keyed by locale and element ID (safe text props only; never override URLs):

```json
"state": {
  "i18n": {
    "en": { "<element-id>": { "title": "<English Title>", "subtitle": "<English Subtitle>" } },
    "ja": { "<element-id>": { "title": "<Japanese Title>", "subtitle": "<Japanese Subtitle>" } }
  }
}
```

## Allowed Client Actions (Zero Worker Quota)

Attach actions on the element's top-level `on.press` field (NOT inside `props`):

- **`copy_text`**: `{ "action": "copy_text", "params": { "text": "hello@example.com", "successMessage": "已复制邮箱" } }`
- **`open_url`**: `{ "action": "open_url", "params": { "url": "https://example.com", "title": "Visit Site" } }`

## Validation & Security Guardrails

Always verify these constraints before responding:

1. **Top-level shape**: `{ "root": "<rootKey>", "elements": { ... } }` where `elements[root]` exists.
2. **Required `children` array**: Every element MUST have `"children": [...]` (leaf components use `"children": []`).
3. **Referential integrity**: Every key listed in any `children` array MUST exist in `elements` (no dangling references, no cycles).
4. **Element & size budgets**: Total elements <= 80 (aim for 8–20 for crisp mobile rendering); serialized size <= 64 KB.
5. **Safe URLs only**:
   - Link URLs (`url`, `href`, `open_url.params.url`): `https://`, `http://`, `mailto:`, or internal shortlink `/slug`.
   - Media/Image URLs (`avatarUrl`, `coverUrl`, `logoUrl`, `audioUrl`, `src`): `https://`, `http://`, or relative `/path` (no `//`).
   - NEVER emit `javascript:`, `data:`, or `vbscript:`.
6. **Verified bundled icons**: Prefer locally bundled icons so SSG pages make zero external icon CDN requests:
   - Lucide: `i-lucide-arrow-up-right`, `i-lucide-globe`, `i-lucide-book-open`, `i-lucide-shopping-bag`, `i-lucide-play-circle`, `i-lucide-mail`, `i-lucide-sparkles`, `i-lucide-download`, `i-lucide-calendar`, `i-lucide-code`, `i-lucide-zap`, `i-lucide-copy`, `i-lucide-rocket`, `i-lucide-layout-grid`, `i-lucide-terminal`, `i-lucide-disc-3`, `i-lucide-music`, `i-lucide-headphones`.
   - Simple Icons: `i-simple-icons-github`, `i-simple-icons-x`, `i-simple-icons-youtube`, `i-simple-icons-bilibili`, `i-simple-icons-telegram`, `i-simple-icons-discord`, `i-simple-icons-instagram`, `i-simple-icons-tiktok`, `i-simple-icons-linkedin`, `i-simple-icons-wechat`, `i-simple-icons-spotify`, `i-simple-icons-applemusic`, `i-simple-icons-youtubemusic`, `i-simple-icons-tidal`, `i-simple-icons-amazonmusic`, `i-simple-icons-deezer`, `i-simple-icons-soundcloud`.
7. **Placement rules**: `on`, `visible`, `repeat`, and `watch` belong on the element object, NEVER inside `props`.

## Structural Skeleton

```json
{
  "root": "root",
  "elements": {
    "root": {
      "type": "Stack",
      "props": { "direction": "vertical", "gap": "md", "align": "stretch" },
      "children": ["<hero-or-profile>", "<content-section-or-service-list>", "<footer-text>"]
    },
    "<hero-or-profile>": {
      "type": "MediaHero",
      "props": { "title": "<Title>", "subtitle": "<Subtitle>", "coverUrl": "<https://...>" },
      "children": []
    },
    "<content-section-or-service-list>": {
      "type": "ServiceList",
      "props": { "variant": "card" },
      "children": ["<service-1>"]
    },
    "<service-1>": {
      "type": "ServiceRow",
      "props": { "title": "<Platform>", "url": "<https://...>", "brandLogo": "spotify", "actionText": "播放" },
      "children": []
    },
    "<footer-text>": {
      "type": "Text",
      "props": { "content": "<Footer>", "variant": "muted", "align": "center" },
      "children": []
    }
  }
}
```
