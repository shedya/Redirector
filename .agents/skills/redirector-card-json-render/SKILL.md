---
name: redirector-card-json-render
description: Design, generate, refine, and validate Redirector bio-link aggregator card layouts using @json-render/vue JSON specs (works with or without MCP). Use when the user asks to create, redesign, or troubleshoot a Redirector link-in-bio / Bento card page, convert a standard card to json-render, or output copy-pasteable card JSON.
---

# Redirector Card Layout Authoring (`json-render`)

Generate safe, catalog-constrained `@json-render/vue` JSON specs for Redirector's static SSG bio-link aggregator cards. Every rendered card inherits the active Redirector theme (`minimal`, `glass`, `midnight`, `sunset`, `forest`, `ocean`), button radius (`rounded`, `pill`, `sharp`), density (`centered`, `compact`), and custom accent color while preserving **0 public Cloudflare Worker quota**.

## Workflow

1. **Understand the brief**: Identify the creator/brand profile, key links, metrics/status highlights, contact actions (e.g. one-click copy email/WeChat), and layout density.
2. **Choose a layout blueprint**:
   - **Bento Creator**: `ProfileHeader` -> `SocialBar` -> 2-column `Grid` (`Metric` + `Metric`) -> `Callout` -> 2-column `Grid` (`LinkTile` x2–4) -> `Stack` (`LinkButton` primary CTA) -> `ActionButton` (`copy_text`) -> `Text` (`muted` footer).
   - **Product Launch**: `Callout` (`success`/`accent`) -> `ProfileHeader` -> `BadgeGroup` -> `LinkButton` (`highlight: true`) -> `Section` wrapping 2-column `LinkTile` `Grid` -> `Text` footer.
   - **Developer Card**: Left-aligned `ProfileHeader` -> `BadgeGroup` -> 3-column `Metric` `Grid` -> `Divider` -> `Section` with `LinkButton` list -> `Divider` -> `SocialBar`.
3. **Output a single valid JSON object**:
   - **Without MCP (default for chat / copy-paste)**: Output **one** complete JSON object inside a single ` ```json ` fenced code block (never RFC 6902 JSONL patches unless explicitly requested, no comments, no trailing commas) so the user can paste it directly into **Admin -> 聚合卡片页编辑 -> 自由布局 (JSON) -> 智能粘贴 AI 结果**.
   - **With Redirector Remote MCP (`/api/mcp`) connected**: Call `upsert_card` with `renderMode: "json-render"` and the generated `jsonSpec` object.
   - **When editing an existing card**: Preserve untouched elements/URLs and output the full updated JSON spec (not a partial diff).

## Allowed Component Catalog (14 Components)

Only use components from this exact whitelist. Unknown component names or raw HTML are rejected.

### Layout Containers (`children` references child element keys)

| Component | Props | Notes |
| --- | --- | --- |
| `Stack` | `direction?: "vertical" \| "horizontal"`, `gap?: "xs" \| "sm" \| "md" \| "lg"`, `align?: "start" \| "center" \| "end" \| "stretch"` | Recommended root component (`direction: "vertical", gap: "md", align: "stretch"`). |
| `Grid` | `columns?: 1 \| 2 \| 3`, `gap?: "xs" \| "sm" \| "md"` | Responsive Bento grid; best for `LinkTile`, `Metric`, or `ImageCard`. |
| `Section` | `title?: string`, `subtitle?: string`, `variant?: "subtle" \| "outline" \| "accent"`, `padding?: "sm" \| "md" \| "lg"` | Grouped card container with optional header. |

### Content & Interactive Leaf Components (MUST include `"children": []`)

| Component | Props | Notes |
| --- | --- | --- |
| `ProfileHeader` | `title` (1–80, required), `subtitle?` (<=120), `bio?` (<=400), `avatarUrl?` (safe image URL), `badge?` (<=32), `align?: "center" \| "left"` | Auto-renders initials when `avatarUrl` is omitted. |
| `SocialBar` | `items` (1–12 items of `{ platform, url, label? }`), `align?: "center" \| "left"` | Allowed platforms: `github`, `x`, `youtube`, `bilibili`, `telegram`, `discord`, `instagram`, `tiktok`, `linkedin`, `email`, `website`, `wechat`. |
| `LinkButton` | `title` (1–80, required), `url` (required), `subtitle?` (<=140), `icon?`, `badge?` (<=24), `highlight?: boolean` | Full-width bio-link button; fires `card_link_click` analytics automatically. |
| `LinkTile` | `title` (1–60, required), `url` (required), `description?` (<=120), `icon?`, `badge?` (<=24), `accent?: boolean` | Compact Bento tile best placed inside `Grid` (`columns: 2`). |
| `Metric` | `label` (1–40, required), `value` (1–32, required), `hint?` (<=60), `icon?` | KPI / status tile for `Grid` (`columns: 2` or `3`). |
| `Callout` | `title` (1–80, required), `body?` (<=280), `tone?: "info" \| "success" \| "warning" \| "accent"`, `icon?` | Highlighted announcement or availability banner. |
| `Text` | `content` (1–500, required), `variant?: "heading" \| "subheading" \| "body" \| "muted"`, `align?: "left" \| "center" \| "right"` | Headings, body paragraphs, or muted footer captions. |
| `BadgeGroup` | `items` (1–16 items of `{ label, icon?, tone?: "default" \| "accent" }`), `align?: "left" \| "center"` | Wrapping row of skills, topics, or status pills. |
| `ImageCard` | `src` (safe image URL, required), `alt` (1–120, required), `caption?` (<=160), `href?` (safe link URL), `aspect?: "wide" \| "square" \| "auto"` | Showcase image card with optional link. |
| `Divider` | `label?` (<=40) | Horizontal separator with optional uppercase label. |
| `ActionButton` | `label` (1–64, required), `hint?` (<=100), `icon?`, `variant?: "solid" \| "soft" \| "outline"` | Triggers a client action via top-level `on.press` (never inside `props`). |

## Allowed Client Actions (Zero Worker Quota)

Attach actions on the element's top-level `on.press` field (NOT inside `props`):

- **`copy_text`**: `{ "action": "copy_text", "params": { "text": "hello@example.com", "successMessage": "已复制邮箱" } }`
- **`open_url`**: `{ "action": "open_url", "params": { "url": "https://example.com", "title": "Visit Site" } }`

## Validation & Security Guardrails

Always verify these constraints before responding:

1. **Top-level shape**: `{ "root": "<rootKey>", "elements": { ... } }` where `elements[root]` exists.
2. **Required `children` array**: Every element MUST have `"children": [...]` (leaf components use `"children": []`).
3. **Referential integrity**: Every key listed in any `children` array MUST exist in `elements` (no dangling references, no cycles).
4. **Element & size budgets**: Total elements <= 80 (aim for 8–18 for crisp mobile rendering); serialized size <= 64 KB.
5. **Safe URLs only**:
   - Link URLs (`url`, `href`, `open_url.params.url`): `https://`, `http://`, `mailto:`, or internal shortlink `/slug`.
   - Image URLs (`avatarUrl`, `src`): `https://`, `http://`, or relative `/path` (no `//`).
   - NEVER emit `javascript:`, `data:`, or `vbscript:`.
6. **Verified bundled icons**: Prefer locally bundled icons so SSG pages make zero external icon CDN requests:
   - Lucide: `i-lucide-arrow-up-right`, `i-lucide-globe`, `i-lucide-book-open`, `i-lucide-shopping-bag`, `i-lucide-play-circle`, `i-lucide-mail`, `i-lucide-sparkles`, `i-lucide-download`, `i-lucide-calendar`, `i-lucide-code`, `i-lucide-zap`, `i-lucide-copy`, `i-lucide-rocket`, `i-lucide-layout-grid`, `i-lucide-terminal`.
   - Simple Icons: `i-simple-icons-github`, `i-simple-icons-x`, `i-simple-icons-youtube`, `i-simple-icons-bilibili`, `i-simple-icons-telegram`, `i-simple-icons-discord`, `i-simple-icons-instagram`, `i-simple-icons-tiktok`, `i-simple-icons-linkedin`, `i-simple-icons-wechat`.
7. **Placement rules**: `on`, `visible`, `repeat`, and `watch` belong on the element object, NEVER inside `props`.

## Complete Working Example

```json
{
  "root": "root",
  "elements": {
    "root": {
      "type": "Stack",
      "props": { "direction": "vertical", "gap": "md", "align": "stretch" },
      "children": ["profile", "socials", "stats", "callout", "bento", "cta", "copy-wechat", "footer"]
    },
    "profile": {
      "type": "ProfileHeader",
      "props": {
        "title": "Shedya Studio",
        "subtitle": "@shedya",
        "badge": "Creator",
        "bio": "独立开发与 Cloudflare 边缘架构实践。所有页面纯静态预渲染。",
        "align": "center"
      },
      "children": []
    },
    "socials": {
      "type": "SocialBar",
      "props": {
        "align": "center",
        "items": [
          { "platform": "github", "url": "https://github.com/shedya/Redirector", "label": "GitHub" },
          { "platform": "x", "url": "https://x.com", "label": "X" },
          { "platform": "email", "url": "mailto:hello@example.com", "label": "Email" }
        ]
      },
      "children": []
    },
    "stats": {
      "type": "Grid",
      "props": { "columns": 2, "gap": "sm" },
      "children": ["m1", "m2"]
    },
    "m1": {
      "type": "Metric",
      "props": { "label": "边缘延迟", "value": "< 15ms", "hint": "0 Worker 额度", "icon": "i-lucide-zap" },
      "children": []
    },
    "m2": {
      "type": "Metric",
      "props": { "label": "开源项目", "value": "12+", "hint": "MIT License", "icon": "i-lucide-code" },
      "children": []
    },
    "callout": {
      "type": "Callout",
      "props": {
        "title": "开放技术咨询与合作",
        "body": "擅长 Nuxt / Cloudflare Workers / 边缘路由与自动化体系。",
        "tone": "accent",
        "icon": "i-lucide-sparkles"
      },
      "children": []
    },
    "bento": {
      "type": "Grid",
      "props": { "columns": 2, "gap": "sm" },
      "children": ["tile-repo", "tile-short"]
    },
    "tile-repo": {
      "type": "LinkTile",
      "props": {
        "title": "开源仓库",
        "description": "查看源码与部署文档",
        "url": "https://github.com/shedya/Redirector",
        "icon": "i-simple-icons-github",
        "badge": "OSS"
      },
      "children": []
    },
    "tile-short": {
      "type": "LinkTile",
      "props": {
        "title": "短链入口",
        "description": "站内原生 302 跳转",
        "url": "/gh",
        "icon": "i-lucide-arrow-up-right",
        "accent": true
      },
      "children": []
    },
    "cta": {
      "type": "LinkButton",
      "props": {
        "title": "一键部署 Redirector",
        "subtitle": "零必填环境变量，直接接入 Cloudflare Workers",
        "url": "https://github.com/shedya/Redirector",
        "icon": "i-lucide-rocket",
        "badge": "FREE",
        "highlight": true
      },
      "children": []
    },
    "copy-wechat": {
      "type": "ActionButton",
      "props": {
        "label": "一键复制联系邮箱",
        "hint": "hello@example.com",
        "icon": "i-lucide-copy",
        "variant": "soft"
      },
      "on": {
        "press": {
          "action": "copy_text",
          "params": {
            "text": "hello@example.com",
            "successMessage": "已复制邮箱地址"
          }
        }
      },
      "children": []
    },
    "footer": {
      "type": "Text",
      "props": {
        "content": "Powered by Redirector · json-render",
        "variant": "muted",
        "align": "center"
      },
      "children": []
    }
  }
}
```
