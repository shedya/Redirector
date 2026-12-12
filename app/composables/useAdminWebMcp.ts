import * as z from 'zod'
import type { DomainMeta } from '~~/shared/schemas/domain'
import type {
  GenerateHeadersResult,
  GenerateRedirectsResult,
} from '~~/shared/utils/cloudflare-artifacts'

export interface WebMcpToolDoc {
  name: string
  scope: '全局后台' | '概览与发布' | '短链跳转' | '聚合卡片' | '域名管理' | '公开卡片页'
  mode: 'readonly' | 'consequential' | 'confirm' | 'action'
  summary: string
}

export const REDIRECTOR_WEBMCP_CATALOG: readonly WebMcpToolDoc[] = [
  {
    name: 'navigate',
    scope: '全局后台',
    mode: 'action',
    summary: 'Nuxt 4.7 内置页面导航工具，可在管理后台各视图间切换',
  },
  {
    name: 'list_domains',
    scope: '全局后台',
    mode: 'readonly',
    summary: '查看已登记域名列表、短链/卡片数量、未发布草稿与 Deploy Hook 状态',
  },
  {
    name: 'select_domain',
    scope: '全局后台',
    mode: 'action',
    summary: '切换当前正在管理的活动域名',
  },
  {
    name: 'preview_artifacts',
    scope: '全局后台',
    mode: 'readonly',
    summary: '预览指定域名将生成的 _redirects、_headers、卡片清单与校验警告',
  },
  {
    name: 'load_artifacts',
    scope: '概览与发布',
    mode: 'readonly',
    summary: '刷新当前域名的构建产物预览（@tool readonly）',
  },
  {
    name: 'handle_quick_seed',
    scope: '概览与发布',
    mode: 'consequential',
    summary: '为空域写入示例短链与聚合卡片数据（@tool consequential）',
  },
  {
    name: 'handle_publish',
    scope: '概览与发布',
    mode: 'confirm',
    summary: '高亮并聚焦发布按钮，交由管理员点击确认触发 Cloudflare 构建（@tool confirm）',
  },
  {
    name: 'list_routes',
    scope: '短链跳转',
    mode: 'readonly',
    summary: '分页搜索当前域名的短链跳转规则与静态/动态配额统计',
  },
  {
    name: 'filter_routes',
    scope: '短链跳转',
    mode: 'readonly',
    summary: '实时筛选页面短链列表的关键词或状态',
  },
  {
    name: 'upsert_route',
    scope: '短链跳转',
    mode: 'consequential',
    summary: '新增或更新单条短链跳转规则，支持自动保存到 D1',
  },
  {
    name: 'open_edit_modal',
    scope: '短链跳转',
    mode: 'readonly',
    summary: '按列表目标打开指定短链的编辑弹窗（@tool readonly + list_targets）',
  },
  {
    name: 'remove_rule',
    scope: '短链跳转',
    mode: 'confirm',
    summary: '高亮指定短链的删除按钮交由人工确认（@tool confirm + list_targets）',
  },
  {
    name: 'save_all_to_d1',
    scope: '短链跳转',
    mode: 'consequential',
    summary: '将短链草稿批量持久化保存到 D1（@tool consequential）',
  },
  {
    name: 'list_cards',
    scope: '聚合卡片',
    mode: 'readonly',
    summary: '列出当前域名的聚合卡片或查看单个卡片的完整配置（含 json-render 布局）',
  },
  {
    name: 'get_card_render_catalog',
    scope: '聚合卡片',
    mode: 'readonly',
    summary: '读取 json-render 受控组件白名单、动作规范、示例模板与 AI 提示词规则',
  },
  {
    name: 'upsert_card',
    scope: '聚合卡片',
    mode: 'consequential',
    summary: '创建或修改聚合卡片（支持标准模式与 json-render 自由布局）并保存到 D1',
  },
  {
    name: 'select_card',
    scope: '聚合卡片',
    mode: 'readonly',
    summary: '在编辑器中切换选中指定聚合卡片（@tool readonly + list_targets）',
  },
  {
    name: 'save_card',
    scope: '聚合卡片',
    mode: 'consequential',
    summary: '保存当前正在编辑的聚合卡片草稿到 D1（@tool consequential）',
  },
  {
    name: 'delete_current_card',
    scope: '聚合卡片',
    mode: 'confirm',
    summary: '高亮删除当前卡片按钮交由人工确认（@tool confirm）',
  },
  {
    name: 'open_create_modal',
    scope: '域名管理',
    mode: 'readonly',
    summary: '打开新增管理域名配置弹窗（@tool readonly）',
  },
  {
    name: 'handle_trigger_publish',
    scope: '域名管理',
    mode: 'confirm',
    summary: '高亮指定域名的触发发布按钮交由人工确认（@tool confirm + list_targets）',
  },
  {
    name: 'handle_delete',
    scope: '域名管理',
    mode: 'confirm',
    summary: '高亮指定域名的移除按钮交由人工确认（@tool confirm + list_targets）',
  },
  {
    name: 'get_card_links',
    scope: '公开卡片页',
    mode: 'readonly',
    summary: '在静态预渲染聚合页读取创作者简介、社媒与主推链接（零 Worker 消耗）',
  },
] as const

export function detectBrowserWebMcp(): boolean {
  if (!import.meta.client) return false
  return Boolean(
    ('modelContext' in document && (document as unknown as { modelContext?: unknown }).modelContext)
    || ('modelContext' in navigator && (navigator as unknown as { modelContext?: unknown }).modelContext),
  )
}

interface ArtifactsPreviewResponse {
  domain: string
  meta: DomainMeta
  hasUnpublishedChanges: boolean
  redirects: GenerateRedirectsResult
  headers: GenerateHeadersResult
  prerenderedCards: string[]
}

export function truncateWebMcpText(text: string, maxChars = 1100): {
  content: string
  truncated: boolean
  totalLines: number
} {
  const totalLines = text ? text.split('\n').length : 0
  if (text.length <= maxChars) {
    return { content: text, truncated: false, totalLines }
  }
  return {
    content: `${text.slice(0, maxChars)}\n... (truncated, ${totalLines} total lines)`,
    truncated: true,
    totalLines,
  }
}

/**
 * Registers global Admin WebMCP tools while the admin layout is mounted.
 * Uses the authenticated browser session (Zero Trust Access) and respects AbortSignal.
 */
export function useAdminWebMcp() {
  const {
    domains,
    activeDomain,
    bootstrapped,
    authError,
    selectDomain,
    refreshDomains,
  } = useAdminState()

  const isReady = computed(() => bootstrapped.value && !authError.value)

  const listDomainsTool = defineAgentTool({
    name: 'list_domains',
    description: 'List all managed shortlink domains with route counts, card counts, publish status, and deploy hook readiness. Use when the user asks which domains are configured or whether changes need publishing.',
    input: z.object({
      refresh: z.boolean().optional().describe('Set true to reload fresh domain status from storage.'),
    }),
    annotations: { readOnlyHint: true },
    async execute({ refresh }, { signal }) {
      if (refresh) {
        await refreshDomains()
      }
      if (signal.aborted) return
      return {
        activeDomain: activeDomain.value || null,
        total: domains.value.length,
        domains: domains.value.slice(0, 20).map(d => ({
          domain: d.domain,
          displayName: d.displayName,
          routes: d.meta.routeCount,
          cards: d.meta.cardCount,
          revision: d.meta.revision,
          publishedRevision: d.meta.lastPublishedRevision,
          unpublished: d.hasUnpublishedChanges,
          hasDeployHook: d.hasDeployHook,
          homeMode: d.homeMode,
        })),
      }
    },
  })

  const selectDomainTool = defineAgentTool({
    name: 'select_domain',
    description: 'Switch the active managed domain in the dashboard. Use when the user wants to view or edit shortlinks, cards, or previews for a different domain.',
    input: z.object({
      domain: z.string().min(1).describe('Hostname of a managed domain, such as demo.example.com.'),
    }),
    async execute({ domain }) {
      const normalized = domain.trim().toLowerCase()
      const matched = domains.value.find(d => d.domain.toLowerCase() === normalized)
      if (!matched) {
        throw new Error(`Domain "${domain}" is not registered. Available: ${domains.value.map(d => d.domain).join(', ') || 'none'}.`)
      }
      selectDomain(matched.domain)
      return {
        activeDomain: matched.domain,
        displayName: matched.displayName,
        routes: matched.meta.routeCount,
        cards: matched.meta.cardCount,
        unpublished: matched.hasUnpublishedChanges,
      }
    },
  })

  const previewArtifactsTool = defineAgentTool({
    name: 'preview_artifacts',
    description: 'Inspect the generated edge redirect rules, cache headers, prerendered card paths, and validation warnings for a domain. Use when the user wants to verify static build output before publishing.',
    input: z.object({
      domain: z.string().optional().describe('Target domain hostname. Defaults to the active domain.'),
      section: z.enum(['summary', 'redirects', 'headers', 'cards']).optional().describe('Which section to return: summary, redirects, headers, or cards.'),
    }),
    annotations: { readOnlyHint: true },
    async execute({ domain, section = 'summary' }, { signal }) {
      const targetDomain = (domain?.trim().toLowerCase() || activeDomain.value || '').trim()
      if (!targetDomain) {
        throw new Error('No active domain selected. Add or select a domain first.')
      }

      const res = await $fetch<ArtifactsPreviewResponse>(
        `/api/domains/${encodeURIComponent(targetDomain)}/artifacts`,
        { signal },
      )

      if (section === 'redirects') {
        const preview = truncateWebMcpText(res.redirects.content)
        return {
          domain: res.domain,
          staticCount: res.redirects.staticCount,
          dynamicCount: res.redirects.dynamicCount,
          ...preview,
          warnings: res.redirects.warnings.slice(0, 5),
          errors: res.redirects.errors.slice(0, 5).map(e => e.message),
        }
      }

      if (section === 'headers') {
        const preview = truncateWebMcpText(res.headers.content)
        return {
          domain: res.domain,
          ...preview,
          errors: res.headers.errors.slice(0, 5),
        }
      }

      if (section === 'cards') {
        return {
          domain: res.domain,
          prerenderedCards: res.prerenderedCards.slice(0, 30),
          totalCards: res.prerenderedCards.length,
        }
      }

      return {
        domain: res.domain,
        revision: res.meta.revision,
        publishedRevision: res.meta.lastPublishedRevision,
        hasUnpublishedChanges: res.hasUnpublishedChanges,
        staticRedirects: res.redirects.staticCount,
        dynamicRedirects: res.redirects.dynamicCount,
        trackedPages: res.redirects.trackedRoutes.length,
        prerenderedCards: res.prerenderedCards.slice(0, 15),
        warnings: res.redirects.warnings.slice(0, 5),
        errors: [
          ...res.redirects.errors.map(e => e.message),
          ...res.headers.errors,
        ].slice(0, 5),
      }
    },
  })

  useAgentTool(listDomainsTool, { enabled: isReady })
  useAgentTool(selectDomainTool, { enabled: () => isReady.value && domains.value.length > 0 })
  useAgentTool(previewArtifactsTool, { enabled: () => isReady.value && Boolean(activeDomain.value) })
}
