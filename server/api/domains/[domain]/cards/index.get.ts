import { defineEventHandler } from 'h3'
import { getStore, getValidatedDomainParam } from '../../../../utils/api-helpers'

export default defineEventHandler(async (event) => {
  const domain = getValidatedDomainParam(event)
  const store = getStore(event)

  const [cards, meta] = await Promise.all([
    store.listCards(domain),
    store.getMeta(domain),
  ])

  return { cards, meta }
})
