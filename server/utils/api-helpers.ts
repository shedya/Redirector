import type { H3Event } from 'h3'
import { createError, getRouterParam } from 'h3'
import * as z from 'zod'
import type { AccessIdentity } from './access-jwt'
import { domainSchema } from '../../shared/schemas/common'
import { requireD1Database } from './cf-env'
import { D1ConfigStore } from './d1-store'

export function getAuthActor(event: H3Event): string {
  const auth = event.context.auth as AccessIdentity | undefined
  return auth?.email || 'unknown'
}

export function getStore(event: H3Event): D1ConfigStore {
  return new D1ConfigStore(requireD1Database(event))
}

export function getValidatedDomainParam(event: H3Event): string {
  const raw = getRouterParam(event, 'domain')
  if (!raw) {
    throw createError({ statusCode: 400, statusMessage: 'Bad Request', message: '缺少 domain 路径参数' })
  }
  const parsed = domainSchema.safeParse(decodeURIComponent(raw))
  if (!parsed.success) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Bad Request',
      message: parsed.error.issues[0]?.message || '域名格式不合法',
    })
  }
  return parsed.data
}

export function parseOrThrow422<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input)
  if (!result.success) {
    throw createError({
      statusCode: 422,
      statusMessage: 'Unprocessable Entity',
      message: result.error.issues[0]?.message || '请求参数校验失败',
      data: {
        issues: result.error.issues.map(i => ({
          path: i.path.join('.'),
          message: i.message,
        })),
      },
    })
  }
  return result.data
}
