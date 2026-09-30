import { describe, expect, it } from 'vitest'
import { amountText } from '@/infrastructure/billing/billing-api-support'
import { LosslessNumber } from '@/infrastructure/ingestion/http/source-http-client'

describe('청구 API 금액 정규화(2C 7-6 수정)', () => {
  it('공급업체 금액을 실적 규칙의 소수점 12자리로 half-even 반올림하고, 12자리 이하는 그대로 둔다', () => {
    // Arrange
    const cases: [unknown, string | null][] = [
      [new LosslessNumber('0.13080438340307526'), '0.130804383403'],
      ['1.0000000000005', '1'],
      ['1.0000000000015', '1.000000000002'],
      ['1.00000000000050001', '1.000000000001'],
      ['-0.1234567890125', '-0.123456789012'],
      ['2.9999999999999', '3'],
      [new LosslessNumber('1.5e-13'), '0'],
      ['-0.0000000000001', '0'],
      ['12.5', '12.5'],
      ['abc', null],
      [12, null],
    ]

    // Act
    const results = cases.map(([value]) => amountText(value))

    // Assert
    expect(results).toEqual(cases.map(([, expected]) => expected))
  })
})
