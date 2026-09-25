import { describe, expect, it } from 'vitest'
import { rankSensitivity, type SensitivityOutcome } from '@/domain/services/sensitivity'
import { calculatedCost, notApplicableCost, unknownCost } from '@/domain/value-objects/cost-value'
import { usd } from '../../../support/values'

const outcome = (total: string, preferredOptionId = 'mix-a'): SensitivityOutcome => ({
  total: calculatedCost(usd(total)),
  preferredOptionId,
})

describe('rankSensitivity', () => {
  it('가정별 낮음·기준·높음 값의 총비용 변화 폭을 계산하고 영향 크기 순으로 정렬한다', () => {
    // Act
    const entries = rankSensitivity([
      {
        assumptionId: 'participation',
        low: outcome('900'),
        base: outcome('1000'),
        high: outcome('1100'),
      },
      {
        assumptionId: 'throughput',
        low: outcome('1400'),
        base: outcome('1000'),
        high: outcome('900'),
      },
      {
        assumptionId: 'gpu-price',
        low: outcome('980'),
        base: outcome('1000'),
        high: outcome('1030'),
      },
    ])

    // Assert
    expect(entries.map((entry) => [entry.assumptionId, entry.swing])).toEqual([
      ['throughput', calculatedCost(usd('500'))],
      ['participation', calculatedCost(usd('200'))],
      ['gpu-price', calculatedCost(usd('50'))],
    ])
  })

  it('낮음 또는 높음 값에서 선호 대안이 달라지면 결론이 달라지는 가정으로 표시한다', () => {
    // Act
    const entries = rankSensitivity([
      {
        assumptionId: 'throughput',
        low: outcome('1400', 'api'),
        base: outcome('1000', 'self-host'),
        high: outcome('900', 'self-host'),
      },
      {
        assumptionId: 'gpu-price',
        low: outcome('980'),
        base: outcome('1000'),
        high: outcome('1030'),
      },
    ])

    // Assert
    expect(entries.map((entry) => [entry.assumptionId, entry.changesDecision])).toEqual([
      ['throughput', true],
      ['gpu-price', false],
    ])
  })

  it('총비용이 미산정인 가정은 변화 폭을 미산정으로 표시하고 목록 끝에 둔다', () => {
    // Act
    const entries = rankSensitivity([
      {
        assumptionId: 'unpriced',
        low: { total: unknownCost('MISSING_PRICE', ['outputPrice']), preferredOptionId: 'mix-a' },
        base: outcome('1000'),
        high: outcome('1100'),
      },
      {
        assumptionId: 'gpu-price',
        low: outcome('980'),
        base: outcome('1000'),
        high: outcome('1030'),
      },
    ])

    // Assert
    expect(entries.map((entry) => entry.assumptionId)).toEqual(['gpu-price', 'unpriced'])
    expect(entries[1]?.swing).toEqual(unknownCost('MISSING_PRICE', ['outputPrice']))
  })

  it('총비용이 적용 불가인 가정은 변화 폭도 같은 사유의 적용 불가다', () => {
    // Act
    const entries = rankSensitivity([
      {
        assumptionId: 'no-users',
        low: { total: notApplicableCost('ZERO_USERS'), preferredOptionId: 'mix-a' },
        base: outcome('1000'),
        high: outcome('1100'),
      },
    ])

    // Assert
    expect(entries[0]?.swing).toEqual(notApplicableCost('ZERO_USERS'))
  })

  it('변화 폭이 같으면 입력 순서를 유지한다', () => {
    // Act
    const entries = rankSensitivity([
      { assumptionId: 'first', low: outcome('900'), base: outcome('1000'), high: outcome('1100') },
      { assumptionId: 'second', low: outcome('950'), base: outcome('1000'), high: outcome('1150') },
    ])

    // Assert
    expect(entries.map((entry) => entry.assumptionId)).toEqual(['first', 'second'])
  })
})
