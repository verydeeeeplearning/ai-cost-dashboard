import { describe, expect, it } from 'vitest'
import { toComparabilityDto } from '@/application/mappers/mix-dto'

describe('toComparabilityDto', () => {
  it('단가 조건과 수요 기준 문제는 대안별 값을 함께 반환한다', () => {
    // Act
    const dto = toComparabilityDto({
      comparable: false,
      optionIds: ['gpu-a', 'gpu-b'],
      issues: [
        {
          code: 'PRICING_CONDITION',
          entries: [
            { optionId: 'gpu-a', value: 'on_demand' },
            { optionId: 'gpu-b', value: 'reserved_1_year' },
          ],
        },
        { code: 'COST_BOUNDARY', optionId: 'gpu-a', missingComponents: ['personnel'] },
      ],
    })

    // Assert
    expect(dto.issues).toEqual([
      {
        code: 'PRICING_CONDITION',
        entries: [
          { optionId: 'gpu-a', value: 'on_demand' },
          { optionId: 'gpu-b', value: 'reserved_1_year' },
        ],
      },
      { code: 'COST_BOUNDARY', optionId: 'gpu-a', missingComponents: ['personnel'] },
    ])
    expect(Object.isFrozen(dto.issues[0])).toBe(true)
  })
})
