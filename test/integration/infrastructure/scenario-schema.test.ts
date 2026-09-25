import { describe, expect, it } from 'vitest'
import { parseJsonStrict } from '@/infrastructure/persistence/scenario-schema'

describe('parseJsonStrict', () => {
  it('JSON을 해석한다', () => {
    expect(parseJsonStrict('{"a":[1,{"b":"c"}]}')).toEqual({ a: [1, { b: 'c' }] })
  })

  it.each(['{"__proto__":{"polluted":true}}', '{"a":{"__proto__":"x"}}', '[{"__proto__":1}]'])(
    '객체의 프로토타입을 가리키는 속성 이름은 위치와 관계없이 거부한다: %s',
    (text) => {
      expect(() => parseJsonStrict(text)).toThrow(SyntaxError)
      expect(({} as Record<string, unknown>).polluted).toBeUndefined()
    },
  )
})
