import { describe, expect, it } from 'vitest'
import * as copy from '@/presentation/copy'

function strings(value: unknown): string[] {
  if (typeof value === 'string') return [value]
  if (value === null || typeof value !== 'object') return []
  return Object.values(value).flatMap(strings)
}

describe('화면 문구의 표현 규칙', () => {
  it('최적·정확·실시간·검증 완료를 사용하지 않는다', () => {
    const values = strings(copy)
    expect(values.length).toBeGreaterThan(100)
    for (const value of values) expect(value).not.toMatch(/최적|정확|실시간|검증\s*완료/)
  })
  it('출처 없이 최신을 사용한 문구가 없다', () => {
    for (const value of strings(copy)) expect(value).not.toContain('최신')
  })
})
