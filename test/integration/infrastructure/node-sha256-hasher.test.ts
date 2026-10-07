import { describe, expect, it } from 'vitest'
import { NodeSha256Hasher } from '@/infrastructure/hashing/node-sha256-hasher'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'

const hasher = new NodeSha256Hasher()
const portable = new Sha256Hasher()

describe('서버 SHA-256 호환성', () => {
  it.each([
    ['', 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'],
    ['abc', 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'],
    [
      'abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq',
      '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1',
    ],
  ])('공개 표준 벡터의 해시를 유지한다: %s', async (text, expected) => {
    expect(await hasher.sha256Hex(text!)).toBe(expected)
  })

  it('한글·보조 평면 문자·짝 없는 surrogate를 기존 UTF-8 규칙으로 처리한다', async () => {
    for (const text of ['월 비용 ₩5,000,000\r\n', '𠮷🙂\u0000', '\ud800x\udfff']) {
      expect(await hasher.sha256Hex(text)).toBe(await portable.sha256Hex(text))
    }
  })

  it('BOM·줄바꿈·바이너리를 문자열로 변환하지 않고 고정 원문 해시로 유지한다', async () => {
    const bytes = Uint8Array.from([0xef, 0xbb, 0xbf, 0, 255, 13, 10, 0x80])
    expect(await hasher.sha256HexOfBytes(bytes)).toBe(await portable.sha256HexOfBytes(bytes))
    expect(await hasher.sha256HexOfBytes(bytes)).not.toBe(
      await hasher.sha256Hex(new TextDecoder().decode(bytes)),
    )
  })

  it('버퍼의 일부 범위만 해시하며 앞뒤의 비공개 바이트를 포함하지 않는다', async () => {
    const buffer = Uint8Array.from([255, 97, 98, 99, 0])
    expect(await hasher.sha256HexOfBytes(buffer.subarray(1, 4))).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    )
  })

  it('패딩 블록 경계와 큰 고정 문서에서도 기존 브라우저 해시와 같다', async () => {
    for (const length of [0, 55, 56, 63, 64, 65, 119, 120, 1000, 1_000_000]) {
      const text = 'a'.repeat(length)
      expect(await hasher.sha256Hex(text)).toBe(await portable.sha256Hex(text))
    }
  })
})
