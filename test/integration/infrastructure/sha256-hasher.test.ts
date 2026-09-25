import { createHash } from 'node:crypto'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'

const hasher = new Sha256Hasher()

describe('Sha256Hasher', () => {
  it.each<[string, string]>([
    ['', 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'],
    ['abc', 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'],
    [
      'abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq',
      '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1',
    ],
  ])('표준 시험 벡터의 해시를 만든다: "%s"', async (text, expected) => {
    expect(await hasher.sha256Hex(text)).toBe(expected)
  })

  it('한글을 포함한 임의 문자열의 해시가 Node.js의 SHA-256과 같다', async () => {
    await fc.assert(
      fc.asyncProperty(fc.string({ unit: 'binary', maxLength: 300 }), async (text) => {
        expect(await hasher.sha256Hex(text)).toBe(
          createHash('sha256').update(text, 'utf8').digest('hex'),
        )
      }),
      { numRuns: 200 },
    )
  })

  it('블록 경계 길이의 입력도 처리한다', async () => {
    for (const length of [55, 56, 63, 64, 65, 119, 120, 1000]) {
      const text = 'a'.repeat(length)
      expect(await hasher.sha256Hex(text)).toBe(createHash('sha256').update(text).digest('hex'))
    }
  })
})
