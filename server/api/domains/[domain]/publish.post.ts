import { defineEventHandler, readBody } from 'h3'
import { getAuthActor, getStore, getValidatedDomainParam } from '../../../utils/api-helpers'
import { getWorkerEnv } from '../../../utils/cf-env'
import { publishDomainNow, type PublishMode } from '../../../utils/publish-domain'

export default defineEventHandler(async (event) => {
  const domain = getValidatedDomainParam(event)
  const store = getStore(event)
  const actor = getAuthActor(event)
  const env = getWorkerEnv(event)

  const body = await readBody<{ mode?: PublishMode, bindDomain?: boolean }>(event).catch(() => null)
  const mode: PublishMode = body?.mode === 'direct' || body?.mode === 'hook' ? body.mode : 'auto'
  const bindDomain = body?.bindDomain !== false

  return publishDomainNow({
    store,
    env,
    domain,
    actor,
    mode,
    bindDomain,
  })
})
