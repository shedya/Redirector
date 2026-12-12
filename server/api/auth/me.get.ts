import { defineEventHandler } from 'h3'
import type { AccessIdentity } from '../../utils/access-jwt'
import { resolveEffectiveAccessConfig } from '../../utils/access-jwt'
import { getWorkerEnv } from '../../utils/cf-env'
import { D1ConfigStore } from '../../utils/d1-store'
import { normalizeDomain } from '../../../shared/schemas/common'
import { createDefaultSystemSettings } from '../../../shared/schemas/settings'

export default defineEventHandler(async (event) => {
  const auth = event.context.auth as AccessIdentity | undefined
  const env = getWorkerEnv(event)
  const effective = await resolveEffectiveAccessConfig(event)

  let settings = createDefaultSystemSettings()
  if (env.DB) {
    try {
      settings = await new D1ConfigStore(env.DB).getSystemSettings()
    }
    catch {
      // Keep default settings if DB is not bound yet
    }
  }

  const hasDirectDeploy = Boolean(
    settings.cfDeployApiToken?.trim() || env.CF_DEPLOY_API_TOKEN?.trim(),
  )
  const hasMcpToken = Boolean(
    settings.mcpTokenHash?.trim() || env.MCP_API_TOKEN?.trim(),
  )

  return {
    user: auth ?? null,
    siteDomain: env.SITE_DOMAIN ? normalizeDomain(env.SITE_DOMAIN) : null,
    adminEnabled: env.ENABLE_ADMIN !== 'false',
    hasDirectDeploy,
    mcp: {
      enabled: settings.mcpEnabled !== false,
      hasToken: hasMcpToken,
      tokenPreview: settings.mcpTokenHash?.trim()
        ? (settings.mcpTokenPreview || 'rdr_****')
        : (env.MCP_API_TOKEN?.trim() ? 'env:MCP_API_TOKEN' : undefined),
    },
    authConfigStatus: {
      configured: effective.source !== 'unconfigured',
      source: effective.source,
      needsAccessSetup: Boolean(auth?.needsAccessSetup),
      detectedTeamDomain: auth?.detectedTeamDomain ?? null,
      detectedAud: auth?.detectedAud ?? null,
    },
    defaults: {
      defaultRedirectStatus: settings.defaultRedirectStatus,
      defaultCacheMaxAgeSeconds: settings.defaultCacheMaxAgeSeconds,
      defaultAnalytics: settings.defaultAnalytics,
    },
  }
})
