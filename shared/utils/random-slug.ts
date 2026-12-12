import {
  isReservedPath,
  normalizeRouteSource,
  RESERVED_CARD_SLUGS,
} from '../schemas/common'

/**
 * Unambiguous lowercase alphanumeric alphabet (omits 0, o, 1, i, l).
 */
export const RANDOM_SLUG_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'

function fillRandomBytes(size: number): Uint8Array {
  const bytes = new Uint8Array(size)
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes)
    return bytes
  }
  for (let i = 0; i < size; i++) {
    bytes[i] = Math.floor(Math.random() * 256)
  }
  return bytes
}

function generateToken(length: number): string {
  const safeLen = Math.max(3, Math.min(16, Math.floor(length)))
  const alphabetLen = RANDOM_SLUG_ALPHABET.length
  const maxUnbiased = Math.floor(256 / alphabetLen) * alphabetLen
  let out = ''

  while (out.length < safeLen) {
    const bytes = fillRandomBytes(safeLen * 2)
    for (const byte of bytes) {
      if (byte >= maxUnbiased) continue
      out += RANDOM_SLUG_ALPHABET[byte % alphabetLen]
      if (out.length >= safeLen) break
    }
  }

  return out
}

export interface RandomSlugOptions {
  length?: number
  existing?: Iterable<string>
}

/**
 * Generates a unique, unambiguous random card slug avoiding reserved system slugs
 * and any existing slugs.
 */
export function generateRandomSlug(options: RandomSlugOptions = {}): string {
  const length = options.length ?? 6
  const taken = new Set<string>()
  if (options.existing) {
    for (const item of options.existing) {
      taken.add(item.trim().toLowerCase().replace(/^\/+/, ''))
    }
  }

  for (let attempt = 0; attempt < 64; attempt++) {
    const token = generateToken(length)
    if (RESERVED_CARD_SLUGS.has(token)) continue
    if (taken.has(token)) continue
    return token
  }

  return generateToken(Math.min(16, length + 2))
}

export interface RandomRouteSourceOptions {
  length?: number
  prefix?: string
  existingSources?: Iterable<string>
  cardSlugs?: Iterable<string>
}

/**
 * Generates a unique random shortlink source path (e.g. "/k7m2xp" or "/promo/k7m2xp"),
 * avoiding reserved system prefixes, existing route sources, and existing card slugs.
 */
export function generateRandomRouteSource(options: RandomRouteSourceOptions = {}): string {
  const length = options.length ?? 6
  const takenSources = new Set<string>()
  if (options.existingSources) {
    for (const s of options.existingSources) {
      const normalized = normalizeRouteSource(s).toLowerCase()
      if (normalized) takenSources.add(normalized)
    }
  }
  if (options.cardSlugs) {
    for (const slug of options.cardSlugs) {
      const normalized = normalizeRouteSource(slug).toLowerCase()
      if (normalized) takenSources.add(normalized)
    }
  }

  const cleanPrefix = options.prefix
    ? normalizeRouteSource(options.prefix).replace(/\/+$/, '')
    : ''
  const usablePrefix = cleanPrefix && cleanPrefix !== '/' && !isReservedPath(cleanPrefix)
    ? cleanPrefix
    : ''

  for (let attempt = 0; attempt < 64; attempt++) {
    const token = generateToken(length)
    const candidate = usablePrefix ? `${usablePrefix}/${token}` : `/${token}`
    const lower = candidate.toLowerCase()
    if (isReservedPath(lower)) continue
    if (takenSources.has(lower)) continue
    return candidate
  }

  const fallback = generateToken(Math.min(16, length + 2))
  return usablePrefix ? `${usablePrefix}/${fallback}` : `/${fallback}`
}
