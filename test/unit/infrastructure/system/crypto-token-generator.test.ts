import { describe, expect, it } from 'vitest'
import { CryptoTokenGenerator } from '@/infrastructure/system/crypto-token-generator'

describe('공개 링크 토큰', () => {
  it('32바이트 난수의 base64url 43자이고, 1000개가 서로 다르다', async () => {
    const generator = new CryptoTokenGenerator()
    const tokens = await Promise.all(Array.from({ length: 1000 }, () => generator.randomToken()))
    expect(new Set(tokens).size).toBe(1000)
    expect(
      tokens.every(
        (token) =>
          /^[A-Za-z0-9_-]{43}$/.test(token) && Buffer.from(token, 'base64url').length === 32,
      ),
    ).toBe(true)
  })
})
