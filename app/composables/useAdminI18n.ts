export type AdminLocale = 'zh-CN' | 'en'

const ADMIN_LOCALE_STORAGE_KEY = '__redirector_admin_locale'

export const ADMIN_MESSAGES = {
  'zh-CN': {
    // Layout & Sidebar
    'nav.overview': '概览与发布',
    'nav.routes': '短链跳转',
    'nav.cards': '聚合卡片页',
    'nav.domains': '域名与部署',
    'nav.settings': '系统设置',
    'nav.viewSite': '查看当前站点首页',
    'badge.unpublished': '待发布',
    'badge.pendingLock': '待锁定',
    'sidebar.selectDomain': '选择管理域名',
    'sidebar.addFirstDomain': '添加第一个域名',
    'sidebar.verifying': '验证中...',
    'sidebar.unauthenticated': '未认证',
    'sidebar.authFailed': '未通过 Zero Trust 鉴权',
    'sidebar.checkingSession': '正在检查会话...',
    'sidebar.localDevMode': '本地开发模式（免 .dev.vars）',
    'sidebar.ztLockedD1': 'Zero Trust · D1 已锁定',
    'sidebar.ztEnv': 'Zero Trust · 环境变量',
    'sidebar.ztPending': 'Zero Trust · 待锁定',
    'sidebar.switchLangTitle': '切换界面语言 (中 / EN)',

    // Auth & Banners
    'auth.deniedTitle': '管理 API 鉴权未通过',
    'auth.retry': '重新验证',
    'auth.lockBtn': '一键锁定 Zero Trust',
    'auth.goSettings': '前往系统设置',
    'auth.firstDeployPrefix': '首次部署：已通过',
    'auth.firstDeploySuffix': '验签，建议立即锁定到后台 D1（无需填写环境变量）。',

    // MCP Modal
    'mcp.label': '远程 MCP',
    'mcp.ready': '已就绪',
    'mcp.pendingToken': '待配 Token',
    'mcp.disabled': '已关闭',
    'mcp.modalTitle': 'Redirector 远程 MCP 服务（Streamable HTTP）',
    'mcp.modalDesc': '标准无状态 MCP 2025-03-26 接口，可直接接入 Cursor、Claude Code、Antigravity、Windsurf 等主流 AI 客户端，公开短链域名依然 0 额度消耗。',

    // Common Actions
    'common.save': '保存',
    'common.saveD1': '保存到 D1',
    'common.saving': '保存中...',
    'common.refresh': '刷新',
    'common.cancel': '取消',
    'common.delete': '删除',
    'common.edit': '编辑',
    'common.copy': '复制',
    'common.preview': '预览',
    'common.publishNow': '一键部署上线',
    'common.publishChanges': '发布变更上线',
    'common.redeploy': '重新一键部署',
    'common.rebuild': '重新触发构建',
    'common.undo': '撤回',
    'common.redo': '重做',

    // Overview Page
    'overview.title': '概览与发布',
    'overview.welcomeTitle': '欢迎使用 Redirector 多域名边缘控制台',
    'overview.welcomeDesc': '当前 D1 数据库中还没有登记域名。您可以先添加一个生产域名并在「系统设置」配置一键部署 API Token，或一键初始化示例数据体验完整流程。',
    'overview.addDomain': '添加管理域名',
    'overview.initDemo': '初始化示例数据',
    'overview.tabRedirects': '_redirects 产物预览',
    'overview.tabHeaders': '_headers 产物预览',
    'overview.tabTracking': '边缘 UA 分流（/_r + /_d）',
    'overview.tabCards': '预渲染静态页清单',

    // Routes Page
    'routes.title': '短链跳转管理',
    'routes.addRule': '新增短链',
    'routes.bulkImport': '批量导入',
    'routes.randomSlug': '随机短链',
    'routes.searchPlaceholder': '搜索源路径、目标 URL、备注或标签...',
    'routes.filterAll': '全部规则',
    'routes.filterEnabled': '仅已启用',
    'routes.filterDisabled': '仅已停用',
    'routes.filterTracked': '仅开启统计',
    'routes.filterDynamic': '仅动态通配',

    // Cards Page
    'cards.title': '聚合卡片页编辑器',
    'cards.newCard': '新建卡片',
    'cards.aiPrompt': '复制 AI 提示词',
    'cards.copySkillUrl': '复制 Skill 链接',
    'cards.fullPreview': '大屏预览',
    'cards.tabProfile': '基础资料',
    'cards.tabLinks': '链接与社交',
    'cards.tabTheme': '外观与布局',
    'cards.tabJson': 'json-render 编排',
    'cards.tabSeo': 'SEO · 多语言 · 统计',
    'cards.previewLocale': '预览语言',
    'cards.i18nTitle': '公开页多语言 (i18n · 0 Worker 额度)',
    'cards.i18nDesc': '自动检测访客浏览器语言并翻译内置按钮/提示词（中/繁/英/日/韩），也可按语言覆写标题、副标题、简介与页脚。',
    'cards.i18nAutoDetect': '自动跟随访客浏览器语言',
    'cards.i18nShowSwitcher': '在页面右上角显示语言切换胶囊',
    'cards.i18nDefaultLocale': '默认回退语言',
    'cards.i18nEditLocale': '编辑该语言的自定义文案（留空则使用默认文案或内置翻译）',
    'cards.i18nFieldTitle': '覆写标题 (title)',
    'cards.i18nFieldSubtitle': '覆写副标题 (subtitle)',
    'cards.i18nFieldBadge': '覆写徽章 (badge)',
    'cards.i18nFieldBio': '覆写简介 (bio)',
    'cards.i18nFieldFooter': '覆写页脚 (footerText)',

    // Domains Page
    'domains.title': '域名与部署',
    'domains.addDomain': '添加域名',
    'domains.selected': '当前选中',
    'domains.emptyHint': '尚未登记任何域名，点击右上角「添加域名」开始配置。',
    'domains.configToken': '配置一键部署 Token',

    // Settings Page
    'settings.title': '系统设置',
    'settings.saveAll': '保存系统设置',
  },
  en: {
    // Layout & Sidebar
    'nav.overview': 'Overview & Deploy',
    'nav.routes': 'Short Links',
    'nav.cards': 'Link Cards',
    'nav.domains': 'Domains & Deploy',
    'nav.settings': 'Settings',
    'nav.viewSite': 'Open Public Site',
    'badge.unpublished': 'Pending',
    'badge.pendingLock': 'Unlock',
    'sidebar.selectDomain': 'Select Domain',
    'sidebar.addFirstDomain': 'Add First Domain',
    'sidebar.verifying': 'Verifying...',
    'sidebar.unauthenticated': 'Unauthenticated',
    'sidebar.authFailed': 'Zero Trust auth failed',
    'sidebar.checkingSession': 'Checking session...',
    'sidebar.localDevMode': 'Local dev mode (no .dev.vars)',
    'sidebar.ztLockedD1': 'Zero Trust · Locked in D1',
    'sidebar.ztEnv': 'Zero Trust · Env Override',
    'sidebar.ztPending': 'Zero Trust · Pending Lock',
    'sidebar.switchLangTitle': 'Switch UI Language (中 / EN)',

    // Auth & Banners
    'auth.deniedTitle': 'Admin API Authentication Failed',
    'auth.retry': 'Retry Auth',
    'auth.lockBtn': 'Lock Zero Trust Now',
    'auth.goSettings': 'Go to Settings',
    'auth.firstDeployPrefix': 'First deploy verified via',
    'auth.firstDeploySuffix': '— lock it into D1 now (no env vars needed).',

    // MCP Modal
    'mcp.label': 'Remote MCP',
    'mcp.ready': 'Ready',
    'mcp.pendingToken': 'Needs Token',
    'mcp.disabled': 'Disabled',
    'mcp.modalTitle': 'Redirector Remote MCP Server (Streamable HTTP)',
    'mcp.modalDesc': 'Stateless MCP 2025-03-26 endpoint for Cursor, Claude Code, Antigravity, Windsurf and other AI clients. Public short-link domains still consume 0 Worker quota.',

    // Common Actions
    'common.save': 'Save',
    'common.saveD1': 'Save to D1',
    'common.saving': 'Saving...',
    'common.refresh': 'Refresh',
    'common.cancel': 'Cancel',
    'common.delete': 'Delete',
    'common.edit': 'Edit',
    'common.copy': 'Copy',
    'common.preview': 'Preview',
    'common.publishNow': 'Deploy Now',
    'common.publishChanges': 'Publish Changes',
    'common.redeploy': 'Redeploy',
    'common.rebuild': 'Trigger Rebuild',
    'common.undo': 'Undo',
    'common.redo': 'Redo',

    // Overview Page
    'overview.title': 'Overview & Deploy',
    'overview.welcomeTitle': 'Welcome to Redirector Edge Console',
    'overview.welcomeDesc': 'No domains are registered in D1 yet. Add a production domain and configure your Direct Deploy API Token in Settings, or initialize demo data to try the workflow.',
    'overview.addDomain': 'Add Domain',
    'overview.initDemo': 'Load Demo Data',
    'overview.tabRedirects': '_redirects Preview',
    'overview.tabHeaders': '_headers Preview',
    'overview.tabTracking': 'Edge UA Split (/_r + /_d)',
    'overview.tabCards': 'Prerendered Static Pages',

    // Routes Page
    'routes.title': 'Short Links',
    'routes.addRule': 'Add Link',
    'routes.bulkImport': 'Bulk Import',
    'routes.randomSlug': 'Random Slug',
    'routes.searchPlaceholder': 'Search path, target URL, note or tags...',
    'routes.filterAll': 'All Rules',
    'routes.filterEnabled': 'Enabled Only',
    'routes.filterDisabled': 'Disabled Only',
    'routes.filterTracked': 'Tracked Only',
    'routes.filterDynamic': 'Dynamic Only',

    // Cards Page
    'cards.title': 'Card Page Editor',
    'cards.newCard': 'New Card',
    'cards.aiPrompt': 'Copy AI Prompt',
    'cards.copySkillUrl': 'Copy Skill URL',
    'cards.fullPreview': 'Full Preview',
    'cards.tabProfile': 'Profile',
    'cards.tabLinks': 'Links & Socials',
    'cards.tabTheme': 'Theme & Layout',
    'cards.tabJson': 'json-render Spec',
    'cards.tabSeo': 'SEO · i18n · Analytics',
    'cards.previewLocale': 'Preview Language',
    'cards.i18nTitle': 'Public Page Multi-Language (i18n · 0 Worker Quota)',
    'cards.i18nDesc': 'Automatically detects visitor browser language and translates built-in labels (zh-CN / zh-TW / en / ja / ko), with optional per-locale overrides for title, subtitle, bio and footer.',
    'cards.i18nAutoDetect': 'Auto-detect visitor browser language',
    'cards.i18nShowSwitcher': 'Show floating language switcher pill (top-right)',
    'cards.i18nDefaultLocale': 'Default fallback language',
    'cards.i18nEditLocale': 'Custom overrides for selected locale (leave blank to keep default or auto-translated copy)',
    'cards.i18nFieldTitle': 'Override title',
    'cards.i18nFieldSubtitle': 'Override subtitle',
    'cards.i18nFieldBadge': 'Override badge',
    'cards.i18nFieldBio': 'Override bio',
    'cards.i18nFieldFooter': 'Override footerText',

    // Domains Page
    'domains.title': 'Domains & Deploy',
    'domains.addDomain': 'Add Domain',
    'domains.selected': 'Active',
    'domains.emptyHint': 'No domains registered yet. Click "Add Domain" in the top right to get started.',
    'domains.configToken': 'Configure Deploy Token',

    // Settings Page
    'settings.title': 'System Settings',
    'settings.saveAll': 'Save Settings',
  },
} as const

export type AdminMessageKey = keyof typeof ADMIN_MESSAGES['zh-CN']

export function useAdminI18n() {
  const locale = useState<AdminLocale>('redirector-admin-locale', () => 'zh-CN')
  const initialized = useState<boolean>('redirector-admin-locale-init', () => false)

  function initAdminLocale() {
    if (!import.meta.client || initialized.value) return
    initialized.value = true
    try {
      const saved = window.localStorage.getItem(ADMIN_LOCALE_STORAGE_KEY)
      if (saved === 'zh-CN' || saved === 'en') {
        locale.value = saved
        return
      }
      const navLang = (navigator.language || '').toLowerCase()
      if (navLang && !navLang.startsWith('zh')) {
        locale.value = 'en'
      }
    }
    catch {
      // ignore storage errors
    }
  }

  function setAdminLocale(next: AdminLocale) {
    locale.value = next
    if (import.meta.client) {
      try {
        window.localStorage.setItem(ADMIN_LOCALE_STORAGE_KEY, next)
      }
      catch {
        // ignore storage errors
      }
    }
  }

  function toggleAdminLocale() {
    setAdminLocale(locale.value === 'zh-CN' ? 'en' : 'zh-CN')
  }

  function t(key: AdminMessageKey): string {
    return ADMIN_MESSAGES[locale.value][key] ?? ADMIN_MESSAGES['zh-CN'][key] ?? key
  }

  return {
    locale,
    initAdminLocale,
    setAdminLocale,
    toggleAdminLocale,
    t,
  }
}
