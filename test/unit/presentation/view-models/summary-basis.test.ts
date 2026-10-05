import { describe, expect, it } from 'vitest'
import type { CostValueDto } from '@/application/dtos/common'
import type { RecommendedMixDto } from '@/application/dtos/decision-summary'
import { recommendedBasisOf } from '@/presentation/view-models/summary-basis'
import { syntheticScenario } from '../../../support/application'

const usd = (amount: string) => ({ amount, currency: 'USD' })
const calculated = (amount: string): CostValueDto => ({ status: 'calculated', value: usd(amount) })

function recommended(overrides: Partial<RecommendedMixDto> = {}): RecommendedMixDto {
  return {
    selection: [{ workloadId: 'analysis', optionId: 'api-balanced' }],
    total: usd('900'),
    differenceFromSelected: calculated('-100'),
    changes: [{ workloadId: 'analysis', fromOptionId: 'gpu-rental', toOptionId: 'api-balanced' }],
    method: 'exhaustive',
    ...overrides,
  }
}

describe('recommendedBasisOf', () => {
  it('추천 조합이 선택 조합보다 저렴하면, 선택만 추천 조합으로 바꾼 시나리오를 계산 기준으로 반환한다', () => {
    // Arrange
    const scenario = syntheticScenario({
      selection: { chat: 'api-balanced', analysis: 'gpu-rental', agent: 'api-flagship' },
    })

    // Act
    const basis = recommendedBasisOf(scenario, recommended())

    // Assert
    expect(basis?.scenario).toEqual({
      ...scenario,
      selection: { chat: 'api-balanced', analysis: 'api-balanced', agent: 'api-flagship' },
    })
    expect(basis?.difference).toEqual(usd('-100'))
    expect(basis?.changes).toHaveLength(1)
  })

  it.each([
    ['추천 조합이 없으면', undefined],
    ['변경할 업무가 없으면', recommended({ changes: [] })],
    ['추천 조합이 같은 금액이면', recommended({ differenceFromSelected: calculated('0') })],
    ['추천 조합이 더 비싸면', recommended({ differenceFromSelected: calculated('50') })],
    [
      '차이를 산정하지 못하면',
      recommended({
        differenceFromSelected: {
          status: 'unknown',
          reasonCode: 'MISSING_PRICE',
          missingFields: [],
        },
      }),
    ],
  ])('%s 선택 조합을 계산 기준으로 유지한다', (_, recommendedMix) => {
    // Act
    const basis = recommendedBasisOf(syntheticScenario(), recommendedMix)

    // Assert
    expect(basis).toBeUndefined()
  })
})
