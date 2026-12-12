import { defineEventHandler } from 'h3'
import { getStore } from '../../utils/api-helpers'
import {
  resolveEffectiveAccessConfig,
  type AccessIdentity,
} from '../../utils/access-jwt'

export default defineEventHandler(async (event) => {
  const store = getStore(event)
  const auth = event.context.auth as AccessIdentity | undefined
  const [settings, effective] = await Promise.all([
    store.getSystemSettings(),
    resolveEffectiveAccessConfig(event),
  ])

  return {
    settings,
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
