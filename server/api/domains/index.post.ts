import { defineEventHandler, readBody } from 'h3'
import { getAuthActor, getStore, parseOrThrow422 } from '../../utils/api-helpers'
import { getWorkerEnv, parseDeployHooksEnvMap } from '../../utils/cf-env'
import { domainConfigInputSchema, toPublicDomainConfig } from '../../../shared/schemas/domain'

export default defineEventHandler(async (event) => {
  const body = await readBody(event)
  const input = parseOrThrow422(domainConfigInputSchema, body)
  const store = getStore(event)
  const actor = getAuthActor(event)
  const env = getWorkerEnv(event)
  const envHooks = parseDeployHooksEnvMap(env.DEPLOY_HOOKS_JSON)

  const saved = await store.upsertDomain(input, actor)
  const meta = await store.getMeta(saved.domain)

  return {
    domain: {
      ...toPublicDomainConfig(saved, Boolean(envHooks[saved.domain])),
      meta,
      hasUnpublishedChanges: meta.revision > meta.lastPublishedRevision,
    },
  }
})
