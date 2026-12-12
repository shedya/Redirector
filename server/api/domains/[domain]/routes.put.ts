import { defineEventHandler, readBody } from 'h3'
import { getAuthActor, getStore, getValidatedDomainParam, parseOrThrow422 } from '../../../utils/api-helpers'
import { saveRoutesPayloadSchema } from '../../../../shared/schemas/route'

export default defineEventHandler(async (event) => {
  const domain = getValidatedDomainParam(event)
  const body = await readBody(event)
  const payload = parseOrThrow422(saveRoutesPayloadSchema, body)
  const store = getStore(event)
  const actor = getAuthActor(event)

  const saved = await store.saveRoutes(domain, payload.routes, actor, payload.etag)
  const meta = await store.getMeta(domain)

  return {
    data: saved.data,
    etag: saved.etag,
    warnings: saved.warnings,
    meta,
  }
})
