import { describe, expect, it } from 'vitest'
import { mergeMissingReasons } from '@/domain/shared/missing-reasons'

describe('mergeMissingReasons', () => {
  it('사유가 하나이면 그 사유를 유지하고, 누락 필드는 중복 없이 합친다', () => {
    expect(
      mergeMissingReasons([
        { reasonCode: 'MISSING_PRICE', missingFields: ['outputPrice'] },
        { reasonCode: 'MISSING_PRICE', missingFields: ['inputPrice', 'outputPrice'] },
      ]),
    ).toEqual({ reasonCode: 'MISSING_PRICE', missingFields: ['outputPrice', 'inputPrice'] })
  })

  it('사유가 여러 개이면 INCOMPLETE_COMPONENTS 사유를 사용한다', () => {
    expect(
      mergeMissingReasons([
        { reasonCode: 'MISSING_PRICE', missingFields: ['outputPrice'] },
        { reasonCode: 'MISSING_THROUGHPUT', missingFields: ['throughputPerGpu'] },
      ]),
    ).toEqual({
      reasonCode: 'INCOMPLETE_COMPONENTS',
      missingFields: ['outputPrice', 'throughputPerGpu'],
    })
  })
})
