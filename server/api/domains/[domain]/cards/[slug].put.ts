import { defineEventHandler, getRouterParam, readBody } from 'h3'
import { getAuthActor, getStore, getValidatedDomainParam, parseOrThrow422 } from '../../../../utils/api-helpers'
import { cardBaseObjectSchema, refineCardRenderMode } from '../../../../../shared/schemas/card'
import { cardSlugSchema } from '../../../../../shared/schemas/common'

const saveCardBodySchema = cardBaseObjectSchema
  .extend({
    originalSlug: cardSlugSchema.optional(),
  })
  .superRefine(refineCardRenderMode)

export default defineEventHandler(async (event) => {
  const domain = getValidatedDomainParam(event)
  const slugParam = getRouterParam(event, 'slug')
  const rawBody = await readBody(event)

  const parsed = parseOrThrow422(saveCardBodySchema, {
    ...(typeof rawBody === 'object' && rawBody !== null ? rawBody : {}),
    slug: (rawBody as { slug?: unknown })?.slug ?? slugParam,
  })

  const { originalSlug, ...cardInput } = parsed
  const store = getStore(event)
  const actor = getAuthActor(event)

  const card = await store.saveCard(domain, cardInput, actor, originalSlug)
  const meta = await store.getMeta(domain)

  return { card, meta }
})
