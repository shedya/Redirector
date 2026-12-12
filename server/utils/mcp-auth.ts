const TOKEN_PREFIX = 'rdr_'

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!)
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  const view = new Uint8Array(digest)
  let hex = ''
  for (let i = 0; i < view.length; i++) {
    hex += view[i]!.toString(16).padStart(2, '0')
  }
  return hex
}

export function timingSafeEqualStrings(a: string, b: string): boolean {
  const aBytes = new TextEncoder().encode(a)
  const bBytes = new TextEncoder().encode(b)
  const maxLen = Math.max(aBytes.length, bBytes.length)
  let diff = aBytes.length ^ bBytes.length
  for (let i = 0; i < maxLen; i++) {
    diff |= (aBytes[i] ?? 0) ^ (bBytes[i] ?? 0)
  }
  return diff === 0
}

export async function generateMcpApiToken(): Promise<{
  token: string
  hash: string
  preview: string
}> {
  const randomBytes = new Uint8Array(32)
  crypto.getRandomValues(randomBytes)
  const token = `${TOKEN_PREFIX}${bytesToBase64Url(randomBytes)}`
  const hash = await sha256Hex(token)
  const preview = `${token.slice(0, 8)}...${token.slice(-4)}`
  return { token, hash, preview }
}

export function extractBearerToken(authorizationHeader?: string | null): string | null {
  if (!authorizationHeader) return null
  const match = authorizationHeader.trim().match(/^Bearer\s+(.+)$/i)
  const token = match?.[1]?.trim()
  return token || null
}

export async function verifyMcpBearerToken(params: {
  providedToken: string | null
  storedHash?: string
  envToken?: string
}): Promise<{ ok: boolean, actor: string }> {
  const provided = params.providedToken?.trim()
  if (!provided) {
    return { ok: false, actor: '' }
  }

  const storedHash = params.storedHash?.trim()
  if (storedHash) {
    const providedHash = await sha256Hex(provided)
    if (timingSafeEqualStrings(providedHash, storedHash)) {
      return { ok: true, actor: 'mcp:token' }
    }
  }

  const envToken = params.envToken?.trim()
  if (envToken && timingSafeEqualStrings(provided, envToken)) {
    return { ok: true, actor: 'mcp:env-token' }
  }

  return { ok: false, actor: '' }
}
