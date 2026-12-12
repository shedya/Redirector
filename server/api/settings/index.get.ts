import { defineEventHandler } from 'h3'
import { toPublicSystemSettings } from '../../../shared/schemas/settings'
import { getStore } from '../../utils/api-helpers'
import { getWorkerEnv } from '../../utils/cf-env'
import {
  resolveEffectiveAccessConfig,
  type AccessIdentity,
} from '../../utils/access-jwt'

export default defineEventHandler(async (event) => {
  const store = getStore(event)
  const env = getWorkerEnv(event)
  const auth = event.context.auth as AccessIdentity | undefined
  const [settings, effective] = await Promise.all([
    store.getSystemSettings(),
    resolveEffectiveAccessConfig(event),
  ])

  return {
    settings: toPublicSystemSettings(settings, {
      hasEnvDeployToken: Boolean(env.CF_DEPLOY_API_TOKEN?.trim()),
      hasEnvMcpToken: Boolean(env.MCP_API_TOKEN?.trim()),
    }),
    effectiveAuth: {
      configured: effective.source !== 'unconfigured',
      source: effective.source,
      teamDomain: effective.teamDomain,
      audCount: effective.allowedAudiences.length,
      needsAccessSetup: Boolean(auth?.needsAccessSetup),
      detectedFromSession: auth?.detectedTeamDomain && auth?.detectedAud
        ? {
            teamDomain: auth.detectedTeamDomain,
            aud: auth.detectedAud,
          }
        : null,
    },
  }
})
