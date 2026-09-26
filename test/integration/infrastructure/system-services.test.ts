import { afterEach, describe, expect, it, vi } from 'vitest'
import { CryptoIdGenerator, SystemClock } from '@/infrastructure/system/system-services'

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

describe('CryptoIdGenerator', () => {
  const original = globalThis.crypto

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('UUID 버전 4 형식의 서로 다른 ID를 만든다', () => {
    // Arrange
    const generator = new CryptoIdGenerator()

    // Act
    const ids = Array.from({ length: 100 }, () => generator.next())

    // Assert
    expect(ids.filter((id) => !UUID_V4.test(id))).toEqual([])
    expect(new Set(ids).size).toBe(100)
  })

  it('보안 컨텍스트가 아니어서 randomUUID가 없으면 getRandomValues로 UUID 버전 4를 만든다', () => {
    // Arrange: HTTP 주소의 브라우저는 randomUUID를 제공하지 않고 getRandomValues만 제공한다.
    vi.stubGlobal('crypto', {
      getRandomValues: (array: Uint8Array) => original.getRandomValues(array),
    })
    const generator = new CryptoIdGenerator()

    // Act
    const ids = Array.from({ length: 100 }, () => generator.next())

    // Assert
    expect(ids.filter((id) => !UUID_V4.test(id))).toEqual([])
    expect(new Set(ids).size).toBe(100)
  })

  it.each([
    [0xff, 'ffffffff-ffff-4fff-bfff-ffffffffffff'],
    [0x00, '00000000-0000-4000-8000-000000000000'],
  ])(
    'randomUUID가 없으면 난수 16바이트의 버전과 변형 비트를 UUID 규칙으로 바꾼다(바이트 %i)',
    (byte, expected) => {
      // Arrange
      vi.stubGlobal('crypto', {
        getRandomValues: (array: Uint8Array) => array.fill(byte),
      })

      // Act
      const id = new CryptoIdGenerator().next()

      // Assert
      expect(id).toBe(expected)
    },
  )
})

describe('SystemClock', () => {
  it('현재 시각을 ISO 8601 형식으로 반환한다', () => {
    // Act
    const now = new SystemClock().now()

    // Assert
    expect(new Date(now).toISOString()).toBe(now)
  })
})
