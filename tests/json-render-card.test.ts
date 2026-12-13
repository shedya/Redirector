import { describe, expect, it } from 'vitest'
import {
  autoFixAndValidateCardJsonSpec,
  buildCardAiPrompt,
  CARD_CATALOG_REFERENCE,
  CARD_JSON_PRESETS,
  CARD_JSON_SPEC_MAX_ELEMENTS,
  CARD_SKILL_RAW_URL,
  cardToJsonRenderSpec,
  extractLinksFromJsonSpec,
  getCardCatalogPrompt,
  parseAiCardSpecOutput,
  validateCardJsonSpec,
} from '../shared/json-render/card-catalog'
import { cardConfigSchema, cardInputSchema } from '../shared/schemas/card'

describe('json-render card catalog & validation', () => {
  it('validates all built-in Bento presets against both catalog and cardInputSchema', () => {
    expect(CARD_JSON_PRESETS.length).toBeGreaterThanOrEqual(3)

    for (const preset of CARD_JSON_PRESETS) {
      const spec = preset.build({
        title: 'Demo Studio',
        subtitle: '@demo.example.com',
        domain: 'demo.example.com',
      })

      const validated = validateCardJsonSpec(spec)
      expect(validated.valid, `Preset "${preset.id}" issues: ${JSON.stringify(validated.issues)}`).toBe(true)
      expect(validated.spec).not.toBeNull()

      const parsedCard = cardInputSchema.safeParse({
        slug: `preset-${preset.id}`,
        enabled: true,
        renderMode: 'json-render',
        title: 'Demo Studio',
        jsonSpec: spec,
      })
      expect(parsedCard.success, `CardInput for preset "${preset.id}"`).toBe(true)
    }
  })

  it('converts a standard card into a valid json-render spec', () => {
    const spec = cardToJsonRenderSpec({
      title: 'Shedya',
      subtitle: '@shedya',
      bio: 'Edge builder',
      badge: 'Creator',
      socials: [
        { platform: 'github', url: 'https://github.com/shedya', label: 'GitHub' },
        { platform: 'email', url: 'mailto:hi@example.com', label: 'Email' },
      ],
      links: [
        {
          id: 'l1',
          title: 'Redirector',
          subtitle: 'Cloudflare shortlink router',
          url: 'https://github.com/shedya/Redirector',
          icon: 'i-simple-icons-github',
          badge: 'STAR',
          highlight: true,
          enabled: true,
        },
        {
          id: 'l2',
          title: 'Disabled link',
          url: 'https://disabled.example.com',
          enabled: false,
        },
      ],
      footerText: 'Powered by Redirector',
    })

    const result = validateCardJsonSpec(spec)
    expect(result.valid).toBe(true)

    const extracted = extractLinksFromJsonSpec(result.spec!)
    expect(extracted.socials).toHaveLength(2)
    expect(extracted.links).toHaveLength(1)
    expect(extracted.links[0]?.title).toBe('Redirector')
  })

  it('blocks unknown components, dangerous URLs, broken children, and oversized specs', () => {
    // Unknown / raw HTML component
    const unknownComp = validateCardJsonSpec({
      root: 'root',
      elements: {
        root: {
          type: 'RawHtml',
          props: { html: '<script>alert(1)</script>' },
          children: [],
        },
      },
    })
    expect(unknownComp.valid).toBe(false)

    // javascript: URL in LinkButton
    const xssLink = validateCardJsonSpec({
      root: 'root',
      elements: {
        root: {
          type: 'LinkButton',
          props: { title: 'Click', url: 'javascript:alert(1)' },
          children: [],
        },
      },
    })
    expect(xssLink.valid).toBe(false)

    // data: URL in ImageCard
    const dataImg = validateCardJsonSpec({
      root: 'root',
      elements: {
        root: {
          type: 'ImageCard',
          props: { src: 'data:text/html,<svg onload=alert(1)>', alt: 'bad' },
          children: [],
        },
      },
    })
    expect(dataImg.valid).toBe(false)

    // Missing child element reference
    const brokenChild = validateCardJsonSpec({
      root: 'root',
      elements: {
        root: {
          type: 'Stack',
          props: { direction: 'vertical' },
          children: ['missing-node'],
        },
      },
    })
    expect(brokenChild.valid).toBe(false)

    // Exceeds element budget
    const tooManyElements: Record<string, unknown> = {
      root: {
        type: 'Stack',
        props: { direction: 'vertical' },
        children: Array.from({ length: CARD_JSON_SPEC_MAX_ELEMENTS }, (_, i) => `t-${i}`),
      },
    }
    for (let i = 0; i < CARD_JSON_SPEC_MAX_ELEMENTS; i++) {
      tooManyElements[`t-${i}`] = {
        type: 'Text',
        props: { content: `Line ${i}` },
        children: [],
      }
    }
    const oversized = validateCardJsonSpec({
      root: 'root',
      elements: tooManyElements,
    })
    expect(oversized.valid).toBe(false)
  })

  it('auto-fixes omitted leaf children arrays cleanly', () => {
    const fixed = autoFixAndValidateCardJsonSpec({
      root: 'root',
      elements: {
        root: {
          type: 'Stack',
          props: { direction: 'vertical', gap: 'sm' },
          children: ['title'],
        },
        title: {
          type: 'Text',
          props: { content: 'Hello json-render', variant: 'heading' },
        },
      },
    })

    expect(fixed.valid).toBe(true)
    expect(fixed.spec?.elements.title?.children).toEqual([])
  })

  it('keeps legacy standard cards backwards-compatible and requires jsonSpec in json-render mode', () => {
    const legacy = cardConfigSchema.parse({
      version: 1,
      slug: 'legacy',
      enabled: true,
      title: 'Legacy Card',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    })
    expect(legacy.renderMode).toBe('standard')
    expect(legacy.jsonSpec).toBeUndefined()

    const missingSpec = cardInputSchema.safeParse({
      slug: 'broken',
      enabled: true,
      renderMode: 'json-render',
      title: 'Missing Spec',
    })
    expect(missingSpec.success).toBe(false)
  })

  it('generates catalog prompt containing registered components and actions', () => {
    const prompt = getCardCatalogPrompt()
    expect(prompt.length).toBeGreaterThan(500)
    for (const comp of CARD_CATALOG_REFERENCE.components) {
      expect(prompt).toContain(comp.name)
    }
    expect(prompt).toContain('copy_text')
    expect(prompt).toContain('open_url')
  })

  it('builds copy-ready non-MCP prompts for create, refine, and system modes', () => {
    const createPrompt = buildCardAiPrompt({
      mode: 'create',
      domain: 'go.example.com',
      slug: 'me',
      title: 'Shedya',
      themePreset: 'midnight',
      userGoal: '做一张极客 Bento 名片，带两个指标卡和一键复制邮箱',
    })
    expect(createPrompt).toContain('go.example.com')
    expect(createPrompt).toContain('极客 Bento 名片')
    expect(createPrompt).toContain('LinkTile')
    expect(createPrompt).toContain('copy_text')
    expect(createPrompt).toContain(CARD_SKILL_RAW_URL)

    const starterSpec = CARD_JSON_PRESETS[0]!.build({ title: 'Shedya' })
    const refinePrompt = buildCardAiPrompt({
      mode: 'refine',
      currentSpec: starterSpec,
      userGoal: '把指标卡改成 3 列',
    })
    expect(refinePrompt).toContain('当前已有 JSON Spec')
    expect(refinePrompt).toContain('把指标卡改成 3 列')
    expect(refinePrompt).toContain('"stats-grid"')
    expect(refinePrompt).toContain(CARD_SKILL_RAW_URL)

    const systemPrompt = buildCardAiPrompt({ mode: 'system' })
    expect(systemPrompt).toContain('受控组件白名单')
    expect(systemPrompt).toContain(CARD_SKILL_RAW_URL)
    expect(systemPrompt).not.toContain('当前卡片上下文')

    const skillMarkdown = buildCardAiPrompt({ mode: 'skill' })
    expect(skillMarkdown).toContain('name: redirector-card-json-render')
    expect(skillMarkdown).toContain('受控组件白名单')
    expect(skillMarkdown).toContain('MediaHero')
    expect(skillMarkdown).toContain('ServiceList')
    expect(skillMarkdown).toContain('ServiceRow')
    expect(skillMarkdown).toContain(CARD_SKILL_RAW_URL)
  })

  it('supports Smart Link MediaHero, ServiceList, and ServiceRow in json-render conversion and extraction', () => {
    const spec = cardToJsonRenderSpec({
      title: 'Album Release\nDeluxe Edition',
      subtitle: '选择收听平台',
      avatarUrl: 'https://cdn.example.com/album.jpg',
      audioPreview: {
        url: 'https://cdn.example.com/clip.mp3',
        artist: 'Artist',
        title: 'Track 01',
      },
      theme: { layout: 'smartlink' },
      links: [
        {
          id: 'l1',
          title: 'Apple Music',
          url: 'https://music.apple.com/1',
          brandLogo: 'apple-music',
          actionText: '播放',
          enabled: true,
        },
        {
          id: 'l2',
          title: 'Spotify',
          url: 'https://open.spotify.com/1',
          brandLogo: 'spotify',
          actionText: '播放',
          enabled: true,
        },
      ],
      footerText: '© Studio',
    })

    const checked = validateCardJsonSpec(spec)
    expect(checked.valid).toBe(true)
    expect(spec.elements.hero?.type).toBe('MediaHero')
    expect(spec.elements.services?.type).toBe('ServiceList')
    expect(spec.elements['service-1']?.type).toBe('ServiceRow')

    const extracted = extractLinksFromJsonSpec(checked.spec!)
    expect(extracted.links).toHaveLength(2)
    expect(extracted.links[0]?.title).toBe('Apple Music')
    expect(extracted.links[1]?.title).toBe('Spotify')
  })

  it('smartly parses AI responses from Markdown fences, wrapped jsonSpec, and JSONL patches', () => {
    const markdownReply = [
      '好的，这是为你生成的 Bento 聚合页 JSON：',
      '```json',
      JSON.stringify({
        root: 'root',
        elements: {
          root: { type: 'Stack', props: { direction: 'vertical', gap: 'md' }, children: ['hero', 'btn'] },
          hero: { type: 'ProfileHeader', props: { title: 'Alice', subtitle: '@alice' } },
          btn: { type: 'LinkButton', props: { title: 'GitHub', url: 'https://github.com/alice', highlight: true } },
        },
      }),
      '```',
      '直接粘贴到后台即可生效！',
    ].join('\n')

    const fromMarkdown = parseAiCardSpecOutput(markdownReply)
    expect(fromMarkdown.valid).toBe(true)
    expect(fromMarkdown.sourceFormat).toBe('markdown-json')
    expect(fromMarkdown.spec?.elements.hero?.children).toEqual([])

    const jsonlPatchReply = [
      '{"op":"add","path":"/root","value":"root"}',
      '{"op":"add","path":"/elements/root","value":{"type":"Stack","props":{"direction":"vertical","gap":"sm"},"children":["txt"]}}',
      '{"op":"add","path":"/elements/txt","value":{"type":"Text","props":{"content":"Compiled from JSONL","variant":"heading"},"children":[]}}',
    ].join('\n')

    const fromJsonl = parseAiCardSpecOutput(jsonlPatchReply)
    expect(fromJsonl.valid).toBe(true)
    expect(fromJsonl.sourceFormat).toBe('jsonl-patch')
    expect(fromJsonl.spec?.root).toBe('root')
    expect(fromJsonl.spec?.elements.txt?.type).toBe('Text')

    const bad = parseAiCardSpecOutput('这不是一个合法的 JSON 响应')
    expect(bad.valid).toBe(false)
    expect(bad.sourceFormat).toBe('unknown')
  })
})

