import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  REDIRECTOR_WEBMCP_CATALOG,
  truncateWebMcpText,
} from '../app/composables/useAdminWebMcp'

const ROOT = resolve(import.meta.dirname, '..')
const VALID_TOOL_NAME_RE = /^[a-zA-Z0-9_.-]{1,30}$/
const JARGON_RE = /\b(?:pinia|vuex|redux|zustand|graphql|grpc|rest api|express|postgres(?:ql)?|mysql|mongodb|nitro|composables?|mutation handler|controller|endpoint|\$fetch|ajax)\b/i
const WHEN_RE = /\bwhen\b/i
const VALID_FLAGS = new Set(['readonly', 'consequential', 'confirm', 'values'])
const snake = (name: string) => name.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase()

const WEBMCP_SOURCE_FILES = [
  'app/composables/useAdminWebMcp.ts',
  'app/pages/admin/index.vue',
  'app/pages/admin/routes.vue',
  'app/pages/admin/cards.vue',
  'app/pages/admin/domains.vue',
  'app/components/CardRenderer.vue',
]

describe('Nuxt 4.7 WebMCP integration', () => {
  it('keeps REDIRECTOR_WEBMCP_CATALOG tool names unique and within budget', () => {
    const seen = new Set<string>()
    for (const entry of REDIRECTOR_WEBMCP_CATALOG) {
      expect(entry.name).toMatch(VALID_TOOL_NAME_RE)
      expect(seen.has(entry.name), `Duplicate catalog entry: ${entry.name}`).toBe(false)
      seen.add(entry.name)
    }

    const confirmTools = new Set(
      REDIRECTOR_WEBMCP_CATALOG.filter(t => t.mode === 'confirm').map(t => t.name),
    )
    expect(confirmTools.has('handle_publish')).toBe(true)
    expect(confirmTools.has('handle_trigger_publish')).toBe(true)
    expect(confirmTools.has('remove_rule')).toBe(true)
    expect(confirmTools.has('delete_current_card')).toBe(true)
    expect(confirmTools.has('handle_delete')).toBe(true)
  })

  it('truncates long preview artifacts to stay within Nuxt WebMCP result budget', () => {
    const short = truncateWebMcpText('/gh https://github.com 302\n/blog https://blog.example.com 302')
    expect(short.truncated).toBe(false)
    expect(short.totalLines).toBe(2)

    const longLines = Array.from({ length: 80 }, (_, i) => `/p${i} https://example.com/item/${i} 302`).join('\n')
    const truncated = truncateWebMcpText(longLines, 500)
    expect(truncated.truncated).toBe(true)
    expect(truncated.totalLines).toBe(80)
    expect(truncated.content.length).toBeLessThan(560)
    expect(truncated.content).toContain('80 total lines')
  })

  it('ensures every defineAgentTool and @tool satisfies Nuxt 4.7 WebMCP lint rules and catalog sync', () => {
    const discoveredToolNames = new Set<string>(['navigate'])

    for (const relPath of WEBMCP_SOURCE_FILES) {
      const source = readFileSync(resolve(ROOT, relPath), 'utf8')

      // Check defineAgentTool({ name: '...', description: '...' })
      const defineRe = /defineAgentTool\(\{[\s\S]*?name:\s*'([^']+)'[\s\S]*?description:\s*'([^']+)'/g
      for (const match of source.matchAll(defineRe)) {
        const name = match[1]!
        const description = match[2]!
        discoveredToolNames.add(name)

        expect(name, `${relPath} tool name`).toMatch(VALID_TOOL_NAME_RE)
        expect(description.length, `${relPath}:${name} description length`).toBeLessThanOrEqual(500)
        expect(WHEN_RE.test(description), `${relPath}:${name} must include "Use when ..."`).toBe(true)
        expect(JARGON_RE.test(description), `${relPath}:${name} must not contain jargon`).toBe(false)
      }

      // Check JSDoc /** ... @tool ... */ followed by function decl
      const jsdocRe = /\/\*\*([\s\S]*?@tool[^\n]*[\s\S]*?)\*\/\s*(?:export\s+)?(?:async\s+)?function\s+(\w+)/g
      for (const match of source.matchAll(jsdocRe)) {
        const docBody = match[1]!
        const fnName = match[2]!
        const toolName = snake(fnName)
        discoveredToolNames.add(toolName)

        const lines = docBody
          .split('\n')
          .map(l => l.replace(/^\s*\*?\s?/, '').trim())
          .filter(Boolean)

        const summary = lines.filter(l => !l.startsWith('@')).join(' ')
        const toolLine = lines.find(l => l.startsWith('@tool')) ?? ''
        const flags = toolLine.replace(/^@tool\s*/, '').split(/\s+/).filter(Boolean)

        expect(toolName, `${relPath}:${fnName}`).toMatch(VALID_TOOL_NAME_RE)
        expect(summary.length, `${relPath}:${fnName} summary length`).toBeGreaterThan(0)
        expect(summary.length, `${relPath}:${fnName} summary max length`).toBeLessThanOrEqual(500)
        expect(WHEN_RE.test(summary), `${relPath}:${fnName} summary must include "Use when ..."`).toBe(true)
        expect(JARGON_RE.test(summary), `${relPath}:${fnName} summary must not contain jargon`).toBe(false)

        for (const flag of flags) {
          expect(VALID_FLAGS.has(flag), `${relPath}:${fnName} unknown flag ${flag}`).toBe(true)
        }
        if (flags.includes('readonly')) {
          expect(flags.includes('confirm') || flags.includes('consequential')).toBe(false)
        }
        if (flags.includes('confirm')) {
          expect(flags.includes('consequential')).toBe(false)
        }
      }
    }

    const catalogNames = new Set<string>(REDIRECTOR_WEBMCP_CATALOG.map(t => t.name))
    expect(catalogNames).toEqual(discoveredToolNames)
  })
})
