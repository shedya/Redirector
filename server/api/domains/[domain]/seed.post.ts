import { createError, defineEventHandler } from 'h3'
import { getAuthActor, getStore, getValidatedDomainParam } from '../../../utils/api-helpers'
import { createDefaultDomainAnalytics } from '../../../../shared/utils/analytics'

export default defineEventHandler(async (event) => {
  const domain = getValidatedDomainParam(event)
  const store = getStore(event)
  const actor = getAuthActor(event)

  const [{ data: existingRoutes }, existingCards, existingDomain] = await Promise.all([
    store.getRoutes(domain),
    store.listCards(domain),
    store.getDomain(domain),
  ])

  if (existingRoutes.routes.length > 0 || existingCards.length > 0) {
    throw createError({
      statusCode: 409,
      statusMessage: 'Conflict',
      message: '当前域名已有数据，为避免覆盖不会写入示例数据',
    })
  }

  if (!existingDomain) {
    await store.upsertDomain({
      domain,
      displayName: domain,
      workerName: '',
      webAnalyticsToken: '',
      analytics: createDefaultDomainAnalytics(),
      defaultRedirectStatus: 302,
      homeMode: 'card',
      homeCardSlug: 'links',
      cacheMaxAgeSeconds: 60,
    }, actor)
  }

  await store.saveCard(domain, {
    slug: 'links',
    enabled: true,
    title: 'Redirector Studio',
    subtitle: `@${domain}`,
    bio: '基于 Cloudflare Workers 静态边缘网络驱动的极速短链与社媒聚合名片。',
    badge: 'Official',
    theme: {
      preset: 'glass',
      buttonStyle: 'rounded',
      layout: 'centered',
    },
    socials: [
      { platform: 'github', url: 'https://github.com/shedya/Redirector', label: 'GitHub' },
      { platform: 'x', url: 'https://x.com', label: 'X' },
      { platform: 'website', url: `https://${domain}`, label: 'Website' },
    ],
    links: [
      {
        id: 'lnk-repo',
        title: '查看开源仓库',
        subtitle: 'Nuxt 4 + Cloudflare Workers Static Assets + D1',
        url: 'https://github.com/shedya/Redirector',
        icon: 'i-simple-icons-github',
        badge: 'NEW',
        highlight: true,
        enabled: true,
      },
      {
        id: 'lnk-docs',
        title: 'Cloudflare Workers 文档',
        subtitle: '了解静态资产、_redirects 与 Zero Trust 最佳实践',
        url: 'https://developers.cloudflare.com/workers/static-assets/',
        icon: 'i-lucide-book-open',
        badge: '',
        highlight: false,
        enabled: true,
      },
      {
        id: 'lnk-short',
        title: '体验原生边缘跳转 (/gh)',
        subtitle: '直接由 Cloudflare 边缘返回 302，零 Worker 调用开销',
        url: '/gh',
        icon: 'i-lucide-sparkles',
        badge: '302',
        highlight: false,
        enabled: true,
      },
    ],
    seo: {
      metaTitle: `Redirector Studio · ${domain}`,
      metaDescription: '极速边缘短链与聚合卡片示例页',
      noindex: false,
    },
    analytics: {
      enableWebAnalytics: true,
    },
    footerText: `Powered by ${domain}`,
  }, actor)

  await store.saveRoutes(domain, [
    {
      id: 'demo-gh',
      source: '/gh',
      target: 'https://github.com/shedya/Redirector',
      status: 302,
      enabled: true,
      trackClicks: true,
      note: 'GitHub 仓库短链（已开启浏览器统计页，curl 原生 302）',
      tags: ['social', 'dev'],
      expiresAt: null,
    },
    {
      id: 'demo-cf',
      source: '/cf',
      target: 'https://developers.cloudflare.com/workers/static-assets/',
      status: 302,
      enabled: true,
      trackClicks: false,
      note: 'Cloudflare Workers 文档',
      tags: ['docs'],
      expiresAt: null,
    },
    {
      id: 'demo-blog',
      source: '/go/*',
      target: 'https://github.com/:splat',
      status: 302,
      enabled: true,
      trackClicks: false,
      note: '动态通配符跳转示例（自动排在静态规则之后）',
      tags: ['dynamic'],
      expiresAt: null,
    },
  ], actor)

  const meta = await store.getMeta(domain)
  return { ok: true, domain, meta }
})
