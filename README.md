# Redirector

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/shedya/Redirector)

基于 **Nuxt 4 + Nitro (Workers Module) + Nuxt UI v4 + Cloudflare Workers with Static Assets + Cloudflare D1 + Cloudflare Zero Trust** 的多域名边缘短链跳转与社媒聚合卡片系统。

> 点击上方 **Deploy to Cloudflare** 按钮可一键克隆并部署管理后台 Worker（自动创建并绑定 D1 数据库，**0 必填环境变量**；部署后开启 Zero Trust Access 即可在后台「系统设置」一键锁定）。

## 架构拓扑图

```mermaid
flowchart TB
  Visitor["浏览器 / 社媒访客"]
  AdminUser["管理员浏览器"]

  Visitor -->|"Cloudflare CDN · WAF / Bot 防护"| PublicWorker
  AdminUser -->|"全站与 *.workers.dev 强制认证"| ZT["Cloudflare Zero Trust Access · 边缘拦截未授权流量"]

  subgraph PublicWorker["公开域名 Workers x N · Assets-Only 零脚本 0 额度"]
    direction TB
    P1["_redirects · 2,000 静态 + 100 动态边缘跳转"]
    P2["_headers · ! Cache-Control 短缓存 + noindex"]
    P3["/{slug}/index.html · Nuxt 预渲染卡片 + CF 统计"]
    P4["404.html · 无效路径与爬虫扫描直接静态 404"]
  end

  ZT -->|"放行并注入 Cf-Access-Jwt-Assertion"| AdminWorker

  subgraph AdminWorker["独立管理后台 Worker x 1"]
    direction TB
    AdminUI["/admin/* · Nuxt UI v4 纯静态多域名控制台 + Nuxt 4.7 WebMCP"]
    AdminAPI["/api/* · run_worker_first + Nitro Worker · RS256 JWKS 二次验签"]
    AdminUI -->|"同源调用管理接口"| AdminAPI
  end

  subgraph BuildCI["Cloudflare Workers Builds CI"]
    direction TB
    SyncD1["1. scripts/sync-d1.ts 拉取当前 SITE_DOMAIN 配置"]
    NuxtBuild["2. nuxt build 预渲染卡片 + 生成 _redirects 与 _headers"]
    StripCfg["3. 剔除 main 与 DB 绑定 -> 输出纯 Assets-Only 配置"]
    SyncD1 --> NuxtBuild --> StripCfg
  end

  D1[("Cloudflare D1 · domains / routes / cards")]

  AdminAPI -->|"1. 原生 env.DB Binding · SQLite 事务 + 乐观锁"| D1
  AdminAPI -->|"2. 手动点击发布 · POST 目标域名 Deploy Hook"| BuildCI
  D1 -->|"只读 API Token · 直连 D1 HTTP REST API"| SyncD1
  StripCfg -->|"3. 自动部署纯静态产物"| PublicWorker
```

## 系统架构思维导图

```mermaid
flowchart LR
  Root(("Redirector 边缘短链与聚合页"))

  Root --> B1["1. 对外公开分发层"]
  Root --> B2["2. 管理后台与双重鉴权"]
  Root --> B3["3. 数据层"]
  Root --> B4["4. 构建与发布流水线"]
  Root --> B5["5. 安全防线与验证"]

  B1 --> B1a["Workers Static Assets"]
  B1 --> B1b["Assets-Only 零脚本模式 · 剔除 main 与 DB 绑定"]
  B1 --> B1c["_redirects 原生跳转 · 2,000 静态 + 100 动态 · 默认 302"]
  B1 --> B1d["/{slug}/index.html · Nuxt SSG 卡片 + OG + CF 统计"]
  B1 --> B1e["_headers · ! Cache-Control 防叠加 + workers.dev noindex"]
  B1 --> B1f["404.html · 爬虫与无效路径直接静态返回 0 额度"]
  B1 --> B1g["WebMCP 只读卡片工具 · get_card_links 零脚本额度"]

  B2 --> B2a["独立 Admin Worker x 1"]
  B2 --> B2b["Zero Trust Access · 边缘拦截未授权流量"]
  B2 --> B2c["Nitro 中间件二次验签 · RS256 JWKS 缓存与自动轮转"]
  B2 --> B2d["Nuxt UI v4 纯静态后台"]
  B2 --> B2e["多域名切换 · 短链批量导入 · 卡片实时预览 · 产物预览"]
  B2 --> B2f["Nuxt 4.7 WebMCP · 浏览器代理工具 + @tool confirm 人工确认 + 实时 Stop"]

  B3 --> B3a["Cloudflare D1 免绑卡强一致 SQLite"]
  B3 --> B3b["domains 表 · 多域名配置 / 私有 Deploy Hook / 发布版本号"]
  B3 --> B3c["routes 表 · 域内源路径唯一约束 + 批处理事务"]
  B3 --> B3d["cards 表 · 聚合卡片 JSON 配置 + 安全改名"]
  B3 --> B3e["版本号乐观锁 · Deploy Hook 脱敏不回传明文"]

  B4 --> B4a["单仓库多 Worker · 按 SITE_DOMAIN 差异化构建"]
  B4 --> B4b["草稿实时落库 + 手动发布 · 3,000 构建分钟/月"]
  B4 --> B4c["sync-d1.ts · 只读 Token 直连 D1 REST API"]
  B4 --> B4d["Nitro compiled 钩子 · 自动生成 _redirects / _headers / wrangler.json"]

  B5 --> B5a["保留路径黑名单拦截"]
  B5 --> B5b["短链与启用卡片 Slug 双层互斥校验"]
  B5 --> B5c["Zod v4 防换行注入与非法协议拦截"]
  B5 --> B5d["Vitest 单元测试 + Wrangler 双模式实测"]
```

### 为什么「所有对外暴露流量」绝对不消耗任何 Workers 额度？

1. **公开短链/卡片域名 (`ENABLE_ADMIN=false`)**：构建钩子会自动移除 `.output/server/wrangler.json` 中的 `main` 脚本与 D1 绑定，部署为 **纯 Static Assets-Only Worker**。无论是 `_redirects` 短链跳转、`/{slug}/index.html` 聚合卡片、还是机器人扫描 `/wp-login.php` / `/api/*` 触发 `404.html`，都没有任何 Worker JS 脚本可被执行——**免费无限，物理级保证 0 Workers 额度消耗、0 D1 读取**。
2. **唯一管理后台域名 (`ENABLE_ADMIN=true`)**：
   * 建议部署在独立管理子域（如 `admin.example.com`），并在 Cloudflare Zero Trust Access 中保护整个域名（含 `*.workers.dev`）。
   * 未认证请求在 Cloudflare Access 边缘层即被拦截，**不会进入 Worker，也不消耗额度**；
   * 通过 Access 认证后，`/api/*` 仍会在 Nitro 中间件内通过原生 Web Crypto 验证 `Cf-Access-Jwt-Assertion` 的 RS256 签名（JWKS 公钥缓存 + 自动轮转刷新）、`aud`、`iss` 与 `exp`。

---

## Nuxt 4.7 WebMCP 浏览器代理能力（Experimental）

本项目启用了 **Nuxt 4.7 原生实验性 WebMCP**（`experimental.webmcp`），在支持浏览器 WebMCP（`document.modelContext` / `navigator.modelContext`）的环境中，AI 代理可直接通过受控工具操作页面，无需猜测 DOM 按钮，也不影响普通浏览器的运行：

* **会话复用、不增加暴露面**：WebMCP 完全运行在浏览器侧，管理后台工具直接复用当前已通过 Cloudflare Zero Trust Access 认证的浏览器会话，无需额外暴露独立服务端 MCP 端口。
* **多层次工具设计**：
  * **全局管理后台**（[useAdminWebMcp.ts](app/composables/useAdminWebMcp.ts)）：内置 `navigate`、`list_domains`、`select_domain`、`preview_artifacts`（支持 `AbortSignal` 中止）。
  * **短链与卡片管理**（[routes.vue](app/pages/admin/routes.vue)、[cards.vue](app/pages/admin/cards.vue)）：提供 Zod v4 校验的 `list_routes` / `filter_routes` / `upsert_route` / `list_cards` / `upsert_card`，以及绑定到真实列表与按钮的 `@tool readonly` / `@tool consequential`（含 `list_targets` 列表定位）。
  * **高风险操作强制人工确认（`@tool confirm`）**：触发构建发布（`handle_publish` / `handle_trigger_publish`）、删除短链（`remove_rule`）、删除卡片（`delete_current_card`）、移除域名（`handle_delete`）仅高亮并聚焦目标按钮，返回 `requires_user_action` 等待管理员亲自点击确认。
  * **实时活动监控与中止**：[AgentActivityBar.vue](app/components/AgentActivityBar.vue) 通过 `useAgentActivity()` 展示 Agent 正在调用的工具并提供一键 **停止（Stop）** 按钮；侧边栏底部 [WebMcpStatusModal.vue](app/components/WebMcpStatusModal.vue) 可随时查看浏览器 WebMCP 就绪状态与工具清单。
  * **公开卡片页只读暴露（0 Worker 额度）**：在预渲染的公开聚合卡片页（[CardRenderer.vue](app/components/CardRenderer.vue)）注册只读 `get_card_links`，纯静态前端运行，不触发任何 Worker 请求；同时 `ENABLE_ADMIN=false` 构建会自动裁剪 `/admin` 页面路由并关闭 `navigate`。
* **本地开发评估**：运行 `pnpm dev` 浏览页面时，Nuxt 会自动将当前页面注册的 WebMCP Schema 写入 `.nuxt/webmcp/schema.json`，可直接配合 `webmcp-evals` 做代理评测。

---

## json-render 自由布局卡片与无 MCP AI 生成

聚合卡片支持「标准表单模式」与「**json-render 自由布局模式**」（基于 `@json-render/core` + `@json-render/vue`），依然在构建时由 Nuxt SSG 预渲染为纯静态 HTML（公开访问 **0 Worker 额度**）：

* **受控组件白名单（[card-catalog.ts](shared/json-render/card-catalog.ts)）**：内置 14 个主题自适应组件（`Stack`、`Grid`、`Section`、`ProfileHeader`、`SocialBar`、`LinkButton`、`LinkTile`、`Metric`、`Callout`、`Text`、`BadgeGroup`、`ImageCard`、`Divider`、`ActionButton`）与 2 个纯客户端动作（`copy_text`、`open_url`），拒绝任意 HTML 与危险协议。
* **不接入 MCP 也能用任意 AI 生成**：在后台 **聚合卡片页编辑 → 自由布局 (JSON)** 中，支持：
  * 一键复制 **新建提示词** / **改稿提示词（自动带上当前卡片上下文）** / **System 规范**，直接发给 ChatGPT / Claude / Gemini / DeepSeek；
  * 点击 **智能粘贴 AI 结果** 或 **智能提取 / 修复**，自动剥离 Markdown 代码块、兼容 JSONL Patch 流并自动修复结构错误，右侧所见即所得实时预览。
* **内置 Agent Skill**：仓库已附带标准 Agent Skill [`.agents/skills/redirector-card-json-render/SKILL.md`](.agents/skills/redirector-card-json-render/SKILL.md)，在 Antigravity / Claude Code / Codex / OpenCode 等工具中打开项目即可自动加载，直接用自然语言生成或迭代卡片 JSON。

---


## 自定义 / 随机短码、自定义状态码与浏览器统计（0 Worker 额度）

* **自定义与一键随机路由**：短链与聚合卡片均支持自定义路径或点击「随机」一键生成 6 位无歧义短码（跳过 `0/o/1/i/l`，自动查重与避开保留路径），短链还支持保留前缀（如输入 `/promo/` 后点击随机生成 `/promo/k7m2xp`）；WebMCP 的 `upsert_route` / `upsert_card` 省略路径或传入 `"random"` 同样自动生成。
* **完整支持自定义状态码（`301` / `302` / `307` / `308`）**：支持在域名级配置默认状态码（同时作用于新建短链、批量导入与首页重定向模式），也支持在短链列表行内或弹窗中逐条一键切换 `301` / `302` / `307` / `308`，批量导入同样支持每行指定或统一指定默认状态码。
* **满血 2,000 静态配额 + 仅占 1 条动态额度的浏览器统计（`curl` 完整支持）**：
  * **未勾选统计（如 `/cf`）**：`_redirects` 只写 1 行 `/cf <目标> <301|302|307|308>`。
  * **勾选统计（如 `/gh`）**：构建直接产出约 1.5 KB 的纯静态页 `/gh.html`（浏览器访问 `/gh` 直接返回 `200`，**0 次多余 302**，地址栏与 Cloudflare Web Analytics 均保持干净的 `/gh`），`_redirects` 也只占 **1 行静态规则** `/_r/gh <目标> <301|302|307|308>`（完整保留 2,000 条静态短链容量）。
  * 当存在开启统计的短链时，`_redirects` 末尾追加全局唯一 1 条动态兜底规则（仅占 `1/100`）：`/_r/* /_d/:splat 307`（使用 `307` 保留 HTTP 方法与 `?query` 参数）。
  * 在 Cloudflare Dashboard → **Rules → Transform Rules → URL Rewrite Rules** 粘贴后台「概览与发布 → 边缘 UA 分流（`/_r` + `/_d`）」生成的 2 条免费规则（Free 套餐免费 10 条，**0 Worker 额度**）：
    1. 非浏览器 / `curl` 访问普通路径 → 边缘静默改写到 `/_r<路径>`：命中已勾选短链时 **`curl -I /gh` 第一跳直接返回自定义 `301/302/307/308`**。
    2. `curl -L` 遇到未勾选短链/卡片时收到 `307 /_d/<路径>`（完整保留 `?query`），由规则 2 通过 Free 原生 `wildcard_replace` 剥离 `/_d` 前缀还原真实路径并按自定义状态码跳转，无死循环。
* **多平台统计同时接入（短链与卡片全程 0 Worker 额度）**：每个域名可在后台「域名与 Hook」同时配置多达 **6 种**统计平台，自动注入开启统计的短链静态页与预渲染聚合卡片页（卡片额外上报非阻塞 `card_view` 与 `card_link_click` 事件）：
  * **Cloudflare Web Analytics**：原生 `beacon.min.js`（完全兼容旧版 `webAnalyticsToken` 字段）。
  * **PostHog（零 SDK 极速 Beacon）**：直接通过 `navigator.sendBeacon` 向 `/i/v0/e/` 发送匿名无 Cookie 事件（`$process_person_profile: false`），支持 **US Cloud / EU Cloud** 一键预设或自建反代地址，无需加载重型 JS SDK。
  * **Umami**：支持 Umami Cloud 与自建实例自定义 `script.js`。
  * **Plausible**：支持 Plausible Cloud 与自建实例自定义脚本地址。
  * **Google Analytics 4 (GA4)**：自动注入 `gtag.js`（`G-XXXXXXXXXX`）并上报短链点击事件。
  * **Custom Beacon Webhook**：通过 `navigator.sendBeacon` 异步 POST JSON，可直接对接 **Matomo / Rybbit / Tinybird** 或任意自建采集接口，不阻塞跳转。

---

## 技术栈

* **全栈框架**：Nuxt 4.7 + Vue 3 + TypeScript（前后端共享 `shared/` Zod v4 Schema，内置实验性 WebMCP）
* **后端运行时**：Nuxt 内置 **Nitro (`cloudflare_module` + `h3`)**，编译为 Cloudflare Worker ES Module
* **管理后台与聚合卡片 UI**：Nuxt UI v4 + Tailwind CSS v4（前后台共用 [CardRenderer.vue](app/components/CardRenderer.vue) 实现所见即所得）
* **数据存储**：Cloudflare D1（免绑卡、强一致 SQLite、免费 500 万读/天 & 10 万写/天）
* **边缘鉴权**：Cloudflare Zero Trust Access + Worker 内 RS256 JWKS 二次验签

---

## 本地开发（零环境变量即开即用）

```bash
# 1. 安装依赖
pnpm install

# 2. 执行本地 D1 建表迁移（也支持首次访问自动建表）
pnpm run db:migrate:local

# 3. 启动本地开发服务器（localhost 自动免鉴权，无需创建 .dev.vars！）
pnpm dev
```

访问 `http://localhost:3000/admin` 即可使用多域名后台、短链管理、聚合卡片实时编辑器、`系统设置` 与 `_redirects` / `_headers` 产物预览。（如需自定义本地开发邮箱或临时测试环境变量覆盖，可按需复制 `.dev.vars.example` 为 `.dev.vars`。）

### 本地验证生产构建产物（含真实 `_redirects` 跳转与 `404.html`）

```bash
# 带示例数据构建管理后台模式并启动 wrangler dev
USE_DEMO_SEED=true SITE_DOMAIN=demo.example.com pnpm run preview

# 构建纯 Assets-Only 公开域名模式（自动 ENABLE_ADMIN=false，无 Worker 脚本）
USE_DEMO_SEED=true SITE_DOMAIN=demo.example.com pnpm run preview:site
```

---

## 生产部署指南（后台集中设置 · 极简环境变量）

### 1. 创建 Cloudflare D1 数据库并执行迁移

```bash
npx wrangler d1 create redirector-db
```

将返回的 `database_id` 填入 `wrangler.jsonc`（一次配置，后续后台与公开域名构建均可自动复用），并执行一次远程建表迁移：

```bash
pnpm run db:migrate:remote
```

### 2. 部署 1 个独立管理后台 Worker（如 `redirector-admin`）— **0 必填环境变量**

在 Cloudflare Dashboard → **Workers & Pages → Create → Connect to Git** 关联本仓库：
* **Build command**: `pnpm run build`
* **Deploy command**: `npx wrangler deploy`
* **Build / Runtime 环境变量**：**无需必填任何环境变量**（`ENABLE_ADMIN` 默认为 `true`，且 D1 绑定已在 `wrangler.jsonc` 声明）
* **开启 Zero Trust Access 并一键锁定**：
  1. 在 Cloudflare Zero Trust 为后台域名及 `*.workers.dev` 开启 Access 访问策略（仅放行管理员邮箱）。
  2. 浏览器访问 `https://<你的后台域名>/admin`，系统会自动通过 Cloudflare Access JWKS（RS256）验签并识别当前会话的 `Team Domain` 与 `AUD Tag`。
  3. 点击顶部引导条或前往 **「系统设置」(`/admin/settings`)** 点击 **「一键锁定 Zero Trust」** 存入 D1，此后永久按 D1 锁定配置鉴权，彻底免填 `CF_ACCESS_TEAM_DOMAIN` / `CF_ACCESS_AUD` 环境变量（若误填锁死，仍可临时在 Worker 运行时设置这两个环境变量作紧急覆盖）。
* 在 **「系统设置」** 中可一次性配置 **全局默认状态码（301/302/307/308）**、**默认缓存时长** 与 **全局 6 平台统计（Cloudflare / PostHog / Umami / Plausible / GA4 / Custom Beacon）**，所有域名自动继承。

### 3. 为每个对外公开域名部署纯静态 Worker（如 `redirector-go`）— **仅 2 个环境变量**

在 Cloudflare Dashboard → **My Profile → API Tokens** 创建一把最小权限 Token（**Account → D1 → Read**；若希望免填 Account/D1 ID，同时勾选 Account Settings Read）。

连接本 Git 仓库创建新的 Worker 项目：
* **Build command**: `pnpm run build:site`（自动裁剪为纯 Assets-Only，**无 Worker 脚本、0 额度消耗**，无需手填 `ENABLE_ADMIN=false`）
* **Deploy command**: `npx wrangler deploy`
* **Build 环境变量（仅 2 个）**：
  * `SITE_DOMAIN=go.example.com`
  * `CF_API_TOKEN=<你的只读 API Token>`（支持自动发现 `CF_ACCOUNT_ID` 与 `CF_D1_DATABASE_ID`；若多账号或最小权限 Token，按后台「系统设置」提示补充 `CF_ACCOUNT_ID` / `CF_D1_DATABASE_ID` 即可）
* Worker 名称自动读取后台 **「域名与 Hook」** 里填写的 `Worker 项目名称`（免填 `WORKER_NAME`），所有统计配置自动合并后台「系统设置」全局默认 + 单域名配置（免填所有统计环境变量）。
* 在该 Worker 的 **Settings → Builds → Deploy Hooks** 创建 Deploy Hook URL，粘贴到后台「域名与 Hook」对应域名即可一键触发静态重建。

---

## 常用脚本

```bash
pnpm test              # 运行 Vitest 单元测试（产物生成、Zero Trust RS256 JWT、真实 SQLite D1 存储、WebMCP 静态规范）
pnpm typecheck         # 运行 Nuxt / vue-tsc 全量类型检查
pnpm run build         # 构建管理后台模式（含 D1 同步）
pnpm run build:site    # 构建纯 Assets-Only 公开域名静态产物（ENABLE_ADMIN=false）
pnpm run db:migrate:local   # 应用本地 D1 迁移
pnpm run db:migrate:remote  # 应用远程生产 D1 迁移
```
