<script setup lang="ts">
import { extractErrorMessage } from '~/composables/useAdminState'

defineProps<{
  collapsed?: boolean
}>()

const toast = useToast()
const { mcpStatus, refreshAuthSession } = useAdminState()

const open = ref(false)
const generating = ref(false)
const revoking = ref(false)
const freshToken = ref('')
const activeClientTab = ref<'json' | 'claude' | 'zerotrust'>('json')

const mcpEndpointUrl = computed(() => {
  if (import.meta.client) {
    return `${window.location.origin}/api/mcp`
  }
  return 'https://your-admin-worker.workers.dev/api/mcp'
})

const displayTokenPlaceholder = computed(() => {
  return freshToken.value || '<替换为刚生成的 rdr_... Token>'
})

const mcpJsonSnippet = computed(() => {
  return JSON.stringify({
    mcpServers: {
      redirector: {
        url: mcpEndpointUrl.value,
        headers: {
          Authorization: `Bearer ${displayTokenPlaceholder.value}`,
        },
      },
    },
  }, null, 2)
})

const claudeCliSnippet = computed(() => {
  return `claude mcp add --transport http redirector ${mcpEndpointUrl.value} \\\n  --header "Authorization: Bearer ${displayTokenPlaceholder.value}"`
})

const zeroTrustServiceTokenSnippet = computed(() => {
  return JSON.stringify({
    mcpServers: {
      redirector: {
        url: mcpEndpointUrl.value,
        headers: {
          Authorization: `Bearer ${displayTokenPlaceholder.value}`,
          'CF-Access-Client-Id': '<你的 Service Token Client ID>',
          'CF-Access-Client-Secret': '<你的 Service Token Client Secret>',
        },
      },
    },
  }, null, 2)
})

const mcpToolsOverview = [
  { name: 'list_domains / upsert_domain', group: '域名管理', desc: '查看/修改域名、首页模式（landing/redirect/card/blank/404）与落地页/404 文案' },
  { name: 'list_routes / upsert_route / delete_route', group: '短链跳转', desc: '增删改短链，支持 randomSlug 随机短码、301/302/307/308 与点击统计开关' },
  { name: 'list_cards / get_card / upsert_card / delete_card', group: '聚合卡片', desc: '直接创建或修改标准卡片与 json-render Bento 卡片（自动安全校验）' },
  { name: 'get_card_json_guide', group: 'AI 规范', desc: '读取完整的 14 个 Bento 组件 Catalog 与预设模板（含 Resource: redirector://card-catalog-prompt）' },
  { name: 'preview_artifacts / publish_domain', group: '一键部署', desc: '预览 _redirects/_headers/静态文件清单，并一键直推纯静态 0 额度 Worker 上线' },
]

const isReady = computed(() => mcpStatus.value.enabled && mcpStatus.value.hasToken)

async function copyText(text: string, label: string) {
  if (!import.meta.client) return
  await navigator.clipboard.writeText(text)
  toast.add({ title: `已复制 ${label}`, color: 'success', duration: 2000 })
}

async function generateToken() {
  generating.value = true
  try {
    const res = await $fetch<{ ok: boolean, token: string, preview: string, message: string }>('/api/settings/mcp-token', {
      method: 'POST',
    })
    freshToken.value = res.token
    await refreshAuthSession()
    toast.add({
      title: 'MCP Token 已生成',
      description: '已自动填入下方配置片段，请及时复制保存。',
      color: 'success',
      icon: 'i-lucide-key-round',
    })
  }
  catch (err) {
    toast.add({
      title: '生成 MCP Token 失败',
      description: extractErrorMessage(err),
      color: 'error',
    })
  }
  finally {
    generating.value = false
  }
}

async function revokeToken() {
  if (import.meta.client && !window.confirm('确定吊销当前 D1 中的 MCP 访问 Token 吗？已连接的 AI 客户端将立即失效。')) {
    return
  }
  revoking.value = true
  try {
    await $fetch('/api/settings/mcp-token', { method: 'DELETE' })
    freshToken.value = ''
    await refreshAuthSession()
    toast.add({
      title: 'MCP Token 已吊销',
      color: 'warning',
    })
  }
  catch (err) {
    toast.add({
      title: '吊销失败',
      description: extractErrorMessage(err),
      color: 'error',
    })
  }
  finally {
    revoking.value = false
  }
}
</script>

<template>
  <div>
    <UTooltip
      :text="
        isReady
          ? '远程 MCP 服务已就绪 (/api/mcp) · 点击查看接入配置'
          : !mcpStatus.enabled
            ? '远程 MCP 服务已关闭 · 可在系统设置中开启'
            : '远程 MCP 服务待生成 Token · 点击一键配置'
      "
    >
      <UButton
        color="neutral"
        variant="subtle"
        size="xs"
        :block="!collapsed"
        :square="collapsed"
        :class="collapsed ? '' : 'justify-between'"
        @click="open = true"
      >
        <span class="flex items-center gap-1.5">
          <span
            class="size-1.5 rounded-full"
            :class="isReady ? 'bg-success' : mcpStatus.enabled ? 'bg-warning' : 'bg-neutral-400'"
          />
          <UIcon name="i-lucide-bot" class="size-3.5 text-primary" />
          <span v-if="!collapsed" class="text-xs font-medium">远程 MCP</span>
        </span>
        <UBadge
          v-if="!collapsed"
          :color="isReady ? 'success' : mcpStatus.enabled ? 'warning' : 'neutral'"
          variant="soft"
          size="xs"
          :label="isReady ? '已就绪' : mcpStatus.enabled ? '待配 Token' : '已关闭'"
        />
      </UButton>
    </UTooltip>

    <UModal
      v-model:open="open"
      title="Redirector 远程 MCP 服务（Streamable HTTP）"
      description="标准无状态 MCP 2025-03-26 接口，可直接接入 Cursor、Claude Code、Antigravity、Windsurf 等所有主流 AI 客户端，公开短链域名依然 0 额度消耗。"
      :ui="{ content: 'sm:max-w-2xl' }"
    >
      <template #body>
        <div class="space-y-4">
          <!-- Endpoint & Token Card -->
          <div class="space-y-3 rounded-xl border border-default bg-elevated/60 p-4">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="min-w-0">
                <p class="text-xs font-medium text-muted">
                  MCP Endpoint URL
                </p>
                <p class="mt-0.5 truncate font-mono text-xs font-semibold text-highlighted">
                  {{ mcpEndpointUrl }}
                </p>
              </div>
              <UButton
                label="复制 URL"
                icon="i-lucide-copy"
                color="neutral"
                variant="outline"
                size="xs"
                @click="copyText(mcpEndpointUrl, 'MCP Endpoint URL')"
              />
            </div>

            <div class="flex flex-wrap items-center justify-between gap-2 border-t border-muted pt-3">
              <div class="text-xs">
                <span class="text-muted">Bearer Token 状态：</span>
                <span v-if="mcpStatus.hasToken" class="font-mono font-medium text-success">
                  已配置 ({{ mcpStatus.tokenPreview }})
                </span>
                <span v-else class="font-medium text-warning">尚未生成</span>
              </div>
              <div class="flex items-center gap-2">
                <UButton
                  :label="mcpStatus.hasToken ? '轮换新 Token' : '一键生成 Token'"
                  icon="i-lucide-key-round"
                  color="primary"
                  size="xs"
                  :loading="generating"
                  @click="generateToken"
                />
                <UButton
                  v-if="mcpStatus.hasToken && mcpStatus.tokenPreview !== 'env:MCP_API_TOKEN'"
                  label="吊销"
                  color="error"
                  variant="ghost"
                  size="xs"
                  :loading="revoking"
                  @click="revokeToken"
                />
              </div>
            </div>

            <UAlert
              v-if="freshToken"
              color="success"
              variant="subtle"
              icon="i-lucide-check-circle"
              title="新 Token 仅本次显示明文（D1 仅保存 SHA-256 哈希）"
            >
              <template #description>
                <div class="mt-1.5 flex items-center gap-2">
                  <code class="flex-1 break-all rounded bg-default px-2 py-1 font-mono text-[11px] text-highlighted">{{ freshToken }}</code>
                  <UButton
                    label="复制"
                    icon="i-lucide-copy"
                    color="success"
                    variant="soft"
                    size="xs"
                    @click="copyText(freshToken, 'MCP Bearer Token')"
                  />
                </div>
              </template>
            </UAlert>
          </div>

          <!-- Client Config Snippets -->
          <div class="space-y-2.5">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-1.5">
                <UButton
                  label="Cursor / Antigravity"
                  size="xs"
                  :color="activeClientTab === 'json' ? 'primary' : 'neutral'"
                  :variant="activeClientTab === 'json' ? 'soft' : 'ghost'"
                  @click="activeClientTab = 'json'"
                />
                <UButton
                  label="Claude Code CLI"
                  size="xs"
                  :color="activeClientTab === 'claude' ? 'primary' : 'neutral'"
                  :variant="activeClientTab === 'claude' ? 'soft' : 'ghost'"
                  @click="activeClientTab = 'claude'"
                />
                <UButton
                  label="Zero Trust 双重鉴权"
                  size="xs"
                  :color="activeClientTab === 'zerotrust' ? 'primary' : 'neutral'"
                  :variant="activeClientTab === 'zerotrust' ? 'soft' : 'ghost'"
                  @click="activeClientTab = 'zerotrust'"
                />
              </div>
              <UButton
                label="复制配置"
                icon="i-lucide-copy"
                color="neutral"
                variant="outline"
                size="xs"
                @click="copyText(
                  activeClientTab === 'json'
                    ? mcpJsonSnippet
                    : activeClientTab === 'claude'
                      ? claudeCliSnippet
                      : zeroTrustServiceTokenSnippet,
                  'MCP 客户端配置',
                )"
              />
            </div>

            <pre class="overflow-x-auto rounded-xl border border-muted bg-default p-3 font-mono text-[11px] leading-relaxed text-default">{{
              activeClientTab === 'json'
                ? mcpJsonSnippet
                : activeClientTab === 'claude'
                  ? claudeCliSnippet
                  : zeroTrustServiceTokenSnippet
            }}</pre>

            <p class="text-[11px] leading-relaxed text-muted">
              <strong class="text-default">Zero Trust Access 接入提示：</strong>
              若后台开启了 Cloudflare Zero Trust，推荐二选一：① 在 Access 中新建针对路径 <code class="font-mono">/api/mcp</code> 的 <strong>Bypass</strong> 策略（由本接口严格校验上方 Bearer Token）；② 或在 Access 中为应用创建 <strong>Service Token</strong>，使用「Zero Trust 双重鉴权」配置同时携带 <code class="font-mono">CF-Access-Client-Id/Secret</code> 与 Bearer Token。
            </p>
          </div>

          <!-- Available MCP Tools Summary -->
          <div class="space-y-2">
            <p class="text-xs font-semibold text-highlighted">
              已暴露 MCP 工具（13 个）
            </p>
            <div class="max-h-52 space-y-1.5 overflow-y-auto pr-1">
              <div
                v-for="item in mcpToolsOverview"
                :key="item.name"
                class="rounded-lg border border-muted bg-default/70 px-3 py-2"
              >
                <div class="flex items-center justify-between gap-2">
                  <code class="font-mono text-[11px] font-semibold text-highlighted">{{ item.name }}</code>
                  <UBadge color="neutral" variant="soft" size="xs" :label="item.group" />
                </div>
                <p class="mt-0.5 text-[11px] text-muted">
                  {{ item.desc }}
                </p>
              </div>
            </div>
          </div>
        </div>
      </template>
    </UModal>
  </div>
</template>
