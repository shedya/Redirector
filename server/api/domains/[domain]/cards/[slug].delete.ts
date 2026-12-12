import { createError, defineEventHandler, getRouterParam } from 'h3'
import { getAuthActor, getStore, getValidatedDomainParam } from '../../../../utils/api-helpers'
import { cardSlugSchema } from '../../../../../shared/schemas/common'

export default defineEventHandler(async (event) => {
  const domain = getValidatedDomainParam(event)
  const rawSlug = getRouterParam(event, 'slug')
  const parsedSlug = cardSlugSchema.safeParse(rawSlug)
  if (!parsedSlug.success) {
    throw createError({ statusCode: 400, statusMessage: 'Bad Request', message: '卡片 Slug 格式不合法' })
  }

  const store = getStore(event)
  const actor = getAuthActor(event)
  await store.deleteCard(domain, parsedSlug.data, actor)
  const meta = await store.getMeta(domain)

  return { ok: true, slug: parsedSlug.data, meta }
})
