import { describe, expect, it } from 'vitest'
import { createApiOption, createGpuOption } from '@/domain/entities/deployment-option'
import {
  checkComparability,
  comparisonSubjectOf,
  type ComparisonSubject,
} from '@/domain/policies/comparability'
import { buildCostBoundary } from '@/domain/value-objects/cost-boundary'
import { apiOptionProps, gpuOptionProps } from '../../../support/builders'
import { d } from '../../../support/values'

const subject = (overrides: Partial<ComparisonSubject> = {}): ComparisonSubject => ({
  optionId: 'option',
  boundary: buildCostBoundary(['compute'], []),
  demandBasisId: 'scenario-1',
  ...overrides,
})

describe('checkComparability', () => {
  it('GPU 임대 단가 조건이 섞이면 PRICING_CONDITION으로 표시한다', () => {
    // Act
    const result = checkComparability([
      subject({ optionId: 'neocloud', pricingCondition: 'reserved_1_year' }),
      subject({ optionId: 'hyperscaler', pricingCondition: 'on_demand' }),
    ])

    // Assert
    expect(result).toEqual({
      comparable: false,
      issues: [
        {
          code: 'PRICING_CONDITION',
          entries: [
            { optionId: 'neocloud', value: 'reserved_1_year' },
            { optionId: 'hyperscaler', value: 'on_demand' },
          ],
        },
      ],
    })
  })

  it('구매 대안과 API 대안은 GPU 임대 단가 조건 비교에서 제외한다', () => {
    // Act
    const result = checkComparability([
      subject({ optionId: 'on-premise', pricingCondition: 'purchase' }),
      subject({ optionId: 'neocloud', pricingCondition: 'reserved_1_year' }),
      subject({ optionId: 'open-api' }),
    ])

    // Assert
    expect(result).toEqual({ comparable: true, issues: [] })
  })

  it('비용 포함 범위가 다르면 COST_BOUNDARY와 대안별 누락 요소를 표시한다', () => {
    // Arrange
    const onPremise = subject({
      optionId: 'on-premise',
      boundary: buildCostBoundary(
        ['compute', 'personnel', 'software', 'facility', 'maintenance'],
        [],
      ),
    })
    const neocloud = subject({
      optionId: 'neocloud',
      boundary: buildCostBoundary(['compute', 'personnel'], ['facility', 'maintenance']),
    })
    const api = subject({
      optionId: 'open-api',
      boundary: buildCostBoundary(
        ['compute'],
        ['personnel', 'software', 'facility', 'maintenance'],
      ),
    })

    // Act
    const result = checkComparability([onPremise, neocloud, api])

    // Assert
    expect(result).toEqual({
      comparable: false,
      issues: [{ code: 'COST_BOUNDARY', optionId: 'neocloud', missingComponents: ['software'] }],
    })
  })

  it('수요 기준이 다르면 DEMAND_BASIS로 표시한다', () => {
    // Act
    const result = checkComparability([
      subject({ optionId: 'a', demandBasisId: 'scenario-1' }),
      subject({ optionId: 'b', demandBasisId: 'workbook-gpu-count' }),
    ])

    // Assert
    expect(result.issues).toEqual([
      {
        code: 'DEMAND_BASIS',
        entries: [
          { optionId: 'a', value: 'scenario-1' },
          { optionId: 'b', value: 'workbook-gpu-count' },
        ],
      },
    ])
  })

  it('여러 조건이 다르면 문제를 모두 반환한다', () => {
    // Act
    const result = checkComparability([
      subject({ optionId: 'a', pricingCondition: 'on_demand', demandBasisId: 'x' }),
      subject({
        optionId: 'b',
        pricingCondition: 'reserved_1_year',
        demandBasisId: 'y',
        boundary: buildCostBoundary(['compute', 'personnel'], []),
      }),
    ])

    // Assert
    expect(result.issues.map((issue) => issue.code)).toEqual([
      'PRICING_CONDITION',
      'COST_BOUNDARY',
      'DEMAND_BASIS',
    ])
  })

  it('조건이 모두 같으면 비교할 수 있다', () => {
    expect(checkComparability([subject({ optionId: 'a' }), subject({ optionId: 'b' })])).toEqual({
      comparable: true,
      issues: [],
    })
  })
})

describe('comparisonSubjectOf', () => {
  it('GPU 대안은 단가 조건과 비용 포함 범위를 사용한다', () => {
    // Arrange
    const option = createGpuOption(
      gpuOptionProps({
        recurringCosts: [{ component: 'personnel', basis: 'per_year', amount: d('240000') }],
        bundledComponents: ['facility', 'maintenance'],
      }),
    )

    // Act
    const result = comparisonSubjectOf(option, 'scenario-1')

    // Assert
    expect(result).toEqual({
      optionId: 'neocloud-a100',
      pricingCondition: 'reserved_1_year',
      boundary: {
        compute: 'calculated',
        personnel: 'calculated',
        software: 'excluded',
        facility: 'bundled',
        maintenance: 'bundled',
      },
      demandBasisId: 'scenario-1',
    })
  })

  it('구매 대안의 단가 조건은 purchase다', () => {
    // Arrange
    const option = createGpuOption(
      gpuOptionProps({ acquisition: { kind: 'purchase', pricePerGpu: d('14500') } }),
    )

    // Act & Assert
    expect(comparisonSubjectOf(option, 'scenario-1').pricingCondition).toBe('purchase')
  })

  it('API 대안은 GPU 단가 조건이 없다', () => {
    // Act
    const result = comparisonSubjectOf(createApiOption(apiOptionProps()), 'scenario-1')

    // Assert
    expect('pricingCondition' in result).toBe(false)
  })
})
