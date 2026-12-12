import { createError, defineEventHandler, readBody } from 'h3'
import {
  systemSettingsInputSchema,
  toPublicSystemSettings,
} from '../../../shared/schemas/settings'
import { getAuthActor, getStore } from '../../utils/api-helpers'
import { getWorkerEnv } from '../../utils/cf-env'
import {
  invalidateAccessSettingsCache,
  resolveEffectiveAccessConfig,
  type AccessIdentity,
} from '../../utils/access-jwt'

export default defineEventHandler(async (event) => {
  const rawBody = await readBody(event)
  const parsed = systemSettingsInputSchema.safeParse(rawBody)
  if (!parsed.success) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Bad Request',
      message: parsed.error.issues.map(i => i.message).join('；'),
    })
  }

  const store = getStore(event)
  const actor = getAuthActor(event)
  const env = getWorkerEnv(event)
  const auth = event.context.auth as AccessIdentity | undefined

  const saved = await store.saveSystemSettings(parsed.data, actor)
  invalidateAccessSettingsCache(env.DB)

  const effective = await resolveEffectiveAccessConfig(event)

  return {
    ok: true,
    settings: toPublicSystemSettings(saved, {
      hasEnvDeployToken: Boolean(env.CF_DEPLOY_API_TOKEN?.trim()),
      hasEnvMcpToken: Boolean(env.MCP_API_TOKEN?.trim()),
    }),
    effectiveAuth: {
      configured: effective.source !== 'unconfigured',
      source: effective.source,
      teamDomain: effective.teamDomain,
      audCount: effective.allowedAudiences.length,
      needsAccessSetup: effective.source === 'unconfigured',
      detectedFromSession: auth?.detectedTeamDomain && auth?.detectedAud
        ? {
            teamDomain: auth.detectedTeamDomain,
            aud: auth.detectedAud,
          }
        : null,
    },
  }
})
