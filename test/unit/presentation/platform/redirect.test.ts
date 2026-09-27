import { describe, expect, it } from 'vitest'
import { safeReturnPath } from '@/presentation/platform/redirect'

describe('로그인 뒤 이동 주소', () => {
  it('/로 시작하는 같은 사이트의 경로를 허용한다', () => {
    expect(safeReturnPath('/projects')).toBe('/projects')
    expect(safeReturnPath('/projects/one?tab=scenarios#latest')).toBe(
      '/projects/one?tab=scenarios#latest',
    )
  })

  it('외부 주소와 //로 시작하는 주소는 /projects로 바꾼다', () => {
    for (const value of [
      null,
      '',
      'https://example.com',
      'http://example.com',
      '//example.com',
      'javascript:alert(1)',
      '/\\example.com',
    ]) {
      expect(safeReturnPath(value)).toBe('/projects')
    }
  })
})
