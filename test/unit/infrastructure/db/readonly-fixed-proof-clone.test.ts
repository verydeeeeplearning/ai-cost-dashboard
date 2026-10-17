import { expect, it, vi } from 'vitest'
import {
  createReadonlyQuerySnapshot,
  memoReadonlyFixedProof,
} from '@/infrastructure/db/readonly-query-snapshot'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'

it('복제 중 prototype setter가 추가돼도 own 자료와 __proto__·constructor를 독립 복제합니다', async () => {
  const fixed = createReadonlyQuerySnapshot({ execute: vi.fn() } as unknown as PlatformDatabase)
  const key = '__readonly_proof_clone_test__'
  const setter = vi.fn()
  const source = JSON.parse('{"__proto__":{"safe":true},"constructor":{"value":"own"}}') as Record<
    string,
    unknown
  >
  Object.defineProperty(source, key, {
    enumerable: true,
    get: () => {
      Object.defineProperty(Object.prototype, key, { configurable: true, set: setter })
      return { values: ['fixed'] }
    },
  })
  try {
    const load = vi.fn(async () => source)
    const first = await memoReadonlyFixedProof(fixed.database, 'fact', { id: 1 }, load)
    const second = await memoReadonlyFixedProof(fixed.database, 'fact', { id: 1 }, load)
    expect(setter).not.toHaveBeenCalled()
    expect(Object.getPrototypeOf(first)).toBe(Object.prototype)
    expect(Object.hasOwn(first, '__proto__')).toBe(true)
    expect(first.__proto__).toEqual({ safe: true })
    expect(first.constructor).toEqual({ value: 'own' })
    const firstValue = first[key] as { values: string[] }
    firstValue.values.push('changed')
    expect(second[key]).toEqual({ values: ['fixed'] })
    expect(load).toHaveBeenCalledTimes(1)
  } finally {
    Reflect.deleteProperty(Object.prototype, key)
    fixed.close()
  }
})
