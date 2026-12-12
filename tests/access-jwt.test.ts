import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  clearJwksCache,
  verifyBootstrapCloudflareAccessJwt,
  verifyCloudflareAccessJwt,
} from '../server/utils/access-jwt'

function toBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const b of bytes) binary += String.fromCharCode(b)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function encodeJsonPart(obj: unknown): string {
  return toBase64Url(new TextEncoder().encode(JSON.stringify(obj)))
}

async function generateRsaKeyPair(kid: string) {
  const pair = await crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['sign', 'verify'],
  )
  const publicJwk = {
    ...(await crypto.subtle.exportKey('jwk', pair.publicKey)),
    kid,
    alg: 'RS256',
    use: 'sig',
  }
  return { privateKey: pair.privateKey, publicJwk }
}

async function signJwt(
  privateKey: CryptoKey,
  header: Record<string, unknown>,
  payload: Record<string, unknown>,
): Promise<string> {
  const signingInput = `${encodeJsonPart(header)}.${encodeJsonPart(payload)}`
  const sigBuf = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    privateKey,
    new TextEncoder().encode(signingInput),
  )
  return `${signingInput}.${toBase64Url(new Uint8Array(sigBuf))}`
}

describe('verifyCloudflareAccessJwt', () => {
  beforeEach(() => {
    clearJwksCache()
  })

  it('verifies a valid RS256 Cloudflare Access JWT and caches JWKS', async () => {
    const { privateKey, publicJwk } = await generateRsaKeyPair('kid-1')
    const now = Math.floor(Date.now() / 1000)

    const token = await signJwt(
      privateKey,
      { alg: 'RS256', kid: 'kid-1', typ: 'JWT' },
      {
        iss: 'https://myteam.cloudflareaccess.com',
        aud: ['aud-tag-123'],
        sub: 'user-uuid-1',
        email: 'admin@example.com',
        exp: now + 600,
        nbf: now - 10,
      },
    )

    const fetcher = vi.fn(async () => new Response(JSON.stringify({ keys: [publicJwk] }), { status: 200 }))

    const id1 = await verifyCloudflareAccessJwt(token, {
      teamDomain: 'myteam.cloudflareaccess.com',
      allowedAudiences: ['aud-tag-123'],
      fetcher,
      nowSeconds: now,
    })
    expect(id1.email).toBe('admin@example.com')
    expect(id1.sub).toBe('user-uuid-1')
    expect(fetcher).toHaveBeenCalledTimes(1)

    // Second call uses cached JWKS without refetching
    await verifyCloudflareAccessJwt(token, {
      teamDomain: 'myteam.cloudflareaccess.com',
      allowedAudiences: ['aud-tag-123'],
      fetcher,
      nowSeconds: now,
    })
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('refreshes JWKS automatically when a rotated kid arrives', async () => {
    const key1 = await generateRsaKeyPair('kid-old')
    const key2 = await generateRsaKeyPair('kid-rotated')
    const now = Math.floor(Date.now() / 1000)

    let callCount = 0
    const fetcher = vi.fn(async () => {
      callCount++
      const keys = callCount === 1 ? [key1.publicJwk] : [key1.publicJwk, key2.publicJwk]
      return new Response(JSON.stringify({ keys }), { status: 200 })
    })

    const token1 = await signJwt(
      key1.privateKey,
      { alg: 'RS256', kid: 'kid-old' },
      { iss: 'https://team.cloudflareaccess.com', aud: ['aud-1'], email: 'a@b.com', exp: now + 300 },
    )
    await verifyCloudflareAccessJwt(token1, {
      teamDomain: 'team.cloudflareaccess.com',
      allowedAudiences: ['aud-1'],
      fetcher,
      nowSeconds: now,
    })
    expect(fetcher).toHaveBeenCalledTimes(1)

    const token2 = await signJwt(
      key2.privateKey,
      { alg: 'RS256', kid: 'kid-rotated' },
      { iss: 'https://team.cloudflareaccess.com', aud: ['aud-1'], email: 'a@b.com', exp: now + 300 },
    )
    const id2 = await verifyCloudflareAccessJwt(token2, {
      teamDomain: 'team.cloudflareaccess.com',
      allowedAudiences: ['aud-1'],
      fetcher,
      nowSeconds: now,
    })
    expect(id2.email).toBe('a@b.com')
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it('rejects expired, wrong-aud, wrong-iss, and tampered tokens', async () => {
    const { privateKey, publicJwk } = await generateRsaKeyPair('kid-sec')
    const now = Math.floor(Date.now() / 1000)
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ keys: [publicJwk] }), { status: 200 }))

    const expiredToken = await signJwt(
      privateKey,
      { alg: 'RS256', kid: 'kid-sec' },
      { iss: 'https://team.cloudflareaccess.com', aud: ['aud-1'], email: 'a@b.com', exp: now - 120 },
    )
    await expect(verifyCloudflareAccessJwt(expiredToken, {
      teamDomain: 'team.cloudflareaccess.com',
      allowedAudiences: ['aud-1'],
      fetcher,
      nowSeconds: now,
    })).rejects.toThrow(/expired/i)

    const wrongAudToken = await signJwt(
      privateKey,
      { alg: 'RS256', kid: 'kid-sec' },
      { iss: 'https://team.cloudflareaccess.com', aud: ['wrong-aud'], email: 'a@b.com', exp: now + 300 },
    )
    await expect(verifyCloudflareAccessJwt(wrongAudToken, {
      teamDomain: 'team.cloudflareaccess.com',
      allowedAudiences: ['aud-1'],
      fetcher,
      nowSeconds: now,
    })).rejects.toThrow(/audience/i)

    const wrongIssToken = await signJwt(
      privateKey,
      { alg: 'RS256', kid: 'kid-sec' },
      { iss: 'https://evil.cloudflareaccess.com', aud: ['aud-1'], email: 'a@b.com', exp: now + 300 },
    )
    await expect(verifyCloudflareAccessJwt(wrongIssToken, {
      teamDomain: 'team.cloudflareaccess.com',
      allowedAudiences: ['aud-1'],
      fetcher,
      nowSeconds: now,
    })).rejects.toThrow(/issuer/i)

    const validToken = await signJwt(
      privateKey,
      { alg: 'RS256', kid: 'kid-sec' },
      { iss: 'https://team.cloudflareaccess.com', aud: ['aud-1'], email: 'a@b.com', exp: now + 300 },
    )
    const parts = validToken.split('.')
    const tamperedPayload = encodeJsonPart({
      iss: 'https://team.cloudflareaccess.com',
      aud: ['aud-1'],
      email: 'hacker@evil.com',
      exp: now + 300,
    })
    const tamperedToken = `${parts[0]}.${tamperedPayload}.${parts[2]}`
    await expect(verifyCloudflareAccessJwt(tamperedToken, {
      teamDomain: 'team.cloudflareaccess.com',
      allowedAudiences: ['aud-1'],
      fetcher,
      nowSeconds: now,
    })).rejects.toThrow(/signature/i)
  })

  it('verifies *.cloudflareaccess.com JWT during zero-env bootstrap and rejects spoofed issuers', async () => {
    const { privateKey, publicJwk } = await generateRsaKeyPair('kid-boot')
    const now = Math.floor(Date.now() / 1000)
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ keys: [publicJwk] }), { status: 200 }))

    const validBootstrapToken = await signJwt(
      privateKey,
      { alg: 'RS256', kid: 'kid-boot' },
      {
        iss: 'https://my-org.cloudflareaccess.com',
        aud: ['aud-bootstrap-999'],
        sub: 'user-boot',
        email: 'owner@example.com',
        exp: now + 300,
      },
    )

    const identity = await verifyBootstrapCloudflareAccessJwt(validBootstrapToken, {
      fetcher,
      nowSeconds: now,
    })
    expect(identity.email).toBe('owner@example.com')
    expect(identity.needsAccessSetup).toBe(true)
    expect(identity.detectedTeamDomain).toBe('my-org.cloudflareaccess.com')
    expect(identity.detectedAud).toBe('aud-bootstrap-999')

    const spoofedIssuerToken = await signJwt(
      privateKey,
      { alg: 'RS256', kid: 'kid-boot' },
      {
        iss: 'https://cloudflareaccess.com.evil.com',
        aud: ['aud-evil'],
        email: 'attacker@evil.com',
        exp: now + 300,
      },
    )
    await expect(verifyBootstrapCloudflareAccessJwt(spoofedIssuerToken, {
      fetcher,
      nowSeconds: now,
    })).rejects.toThrow(/cloudflareaccess\.com/i)
  })
})
