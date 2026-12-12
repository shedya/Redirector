import { defineEventHandler } from 'h3'
import { getStore, getValidatedDomainParam } from '../../utils/api-helpers'

export default defineEventHandler(async (event) => {
  const domain = getValidatedDomainParam(event)
  const store = getStore(event)
  await store.deleteDomain(domain)
  return { ok: true, domain }
})
