<script setup lang="ts">
import {
  detectBrowserWebMcp,
  REDIRECTOR_WEBMCP_CATALOG,
  type WebMcpToolDoc,
} from '~/composables/useAdminWebMcp'

defineProps<{
  collapsed?: boolean
}>()

const open = ref(false)
const supported = ref(false)
const activeScope = ref<string>('全部')

onMounted(() => {
  supported.value = detectBrowserWebMcp()
})

const scopes = computed(() => {
  const unique = [...new Set(REDIRECTOR_WEBMCP_CATALOG.map(t => t.scope))]
  return ['全部', ...unique]
})

const filteredTools = computed(() => {
  if (activeScope.value === '全部') return REDIRECTOR_WEBMCP_CATALOG
  return REDIRECTOR_WEBMCP_CATALOG.filter(t => t.scope === activeScope.value)
})

function modeBadgeColor(mode: WebMcpToolDoc['mode']): 'info' | 'warning' | 'error' | 'neutral' {
  switch (mode) {
    case 'readonly':
      return 'info'
    case 'confirm':
      return 'warning'
    case 'consequential':
      return 'error'
    default:
      return 'neutral'
  }
}

function modeBadgeLabel(mode: WebMcpToolDoc['mode']): string {
  switch (mode) {
    case 'readonly':
      return '只读'
    case 'confirm':
      return '需人工确认'
    case 'consequential':
      return '写入变更'
    default:
      return '页面操作'
  }
}
</script>

<template>
  <div>
    <UButton
      :label="collapsed ? undefined : 'WebMCP 工具'"
      icon="i-lucide-bot"
      color="neutral"
      variant="ghost"
      size="xs"
      :block="!collapsed"
      class="justify-start"
      @click="open = true"
    >
      <template v-if="!collapsed" #trailing>
        <UBadge
          :color="supported ? 'success' : 'neutral'"
          variant="subtle"
          size="xs"
          class="ml-auto"
          :label="supported ? '已就绪' : `${REDIRECTOR_WEBMCP_CATALOG.length}`"
        />
      </template>
    </UButton>

    <UModal
      v-model:open="open"
      title="Nuxt 4.7 WebMCP 浏览器代理工具"
      description="页面已内置实验性 WebMCP 支持，浏览器内的 AI Agent 可直接调用受控工具管理短链与聚合卡片。"
      :ui="{ content: 'sm:max-w-2xl' }"
    >
      <template #body>
        <div class="space-y-4">
          <UAlert
            :color="supported ? 'success' : 'info'"
            variant="subtle"
            :icon="supported ? 'i-lucide-check-circle' : 'i-lucide-info'"
            :title="supported ? '当前浏览器已启用 WebMCP（modelContext 可用）' : '当前浏览器尚未开启 WebMCP API'"
            :description="supported
              ? '页面工具已自动注册到浏览器 ModelContext。浏览器代理可直接复用您当前的 Zero Trust 会话执行只读查询或草稿编辑。'
              : '在不支持 WebMCP 的浏览器中不会产生任何副作用。可在支持实验性 WebMCP 的 Chrome 中启用对应实验开关体验，或在本地 pnpm dev 时查看自动生成的 .nuxt/webmcp/schema.json。'"
          />

          <div class="rounded-xl border border-muted bg-default p-3.5 text-xs text-muted space-y-1">
            <p class="font-medium text-highlighted">
              安全与零额度约束：
            </p>
            <p>• <span class="text-default">会话复用</span>：完全在浏览器端运行，直接沿用当前 Zero Trust Access 鉴权会话，不新增未受保护的服务端接口。</p>
            <p>• <span class="text-default">人工确认</span>：发布构建、删除短链/卡片/域名均标记为 <code class="font-mono">@tool confirm</code>，Agent 仅高亮按钮等待管理员点击确认。</p>
            <p>• <span class="text-default">随时中止</span>：Agent 执行任意工具期间，右下角会出现实时进度条，可一键点击「停止」中止请求。</p>
            <p>• <span class="text-default">零公开额度</span>：公开域名（<code class="font-mono">ENABLE_ADMIN=false</code>）仅在静态卡片页提供只读 <code class="font-mono">get_card_links</code>，0 Worker 消耗。</p>
          </div>

          <div class="flex flex-wrap gap-1.5">
            <UButton
              v-for="scope in scopes"
              :key="scope"
              :label="scope"
              size="xs"
              :color="activeScope === scope ? 'primary' : 'neutral'"
              :variant="activeScope === scope ? 'soft' : 'ghost'"
              @click="activeScope = scope"
            />
          </div>

          <div class="max-h-80 space-y-2 overflow-y-auto pr-1">
            <div
              v-for="tool in filteredTools"
              :key="`${tool.scope}-${tool.name}`"
              class="rounded-xl border border-default bg-elevated/60 px-3.5 py-2.5"
            >
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex items-center gap-2">
                  <code class="font-mono text-xs font-semibold text-highlighted">{{ tool.name }}</code>
                  <UBadge
                    color="neutral"
                    variant="outline"
                    size="xs"
                    :label="tool.scope"
                  />
                </div>
                <UBadge
                  :color="modeBadgeColor(tool.mode)"
                  variant="subtle"
                  size="xs"
                  :label="modeBadgeLabel(tool.mode)"
                />
              </div>
              <p class="mt-1 text-xs text-muted">
                {{ tool.summary }}
              </p>
            </div>
          </div>
        </div>
      </template>
    </UModal>
  </div>
</template>
