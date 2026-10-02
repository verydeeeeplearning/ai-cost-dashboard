import { describe, expect, it } from 'vitest'
import type { ComparisonBasis } from '@/domain/platform/calculations/calculation-run'
import {
  changeDimensionsOf,
  comparabilityIssues,
  compareRunAmounts,
  compareWorkloadAmounts,
  comparisonKindOf,
  requestedKindIssues,
  requiresEngineBaseline,
  type RunComparisonFacts,
} from '@/domain/platform/comparisons/comparison'
import { calculatedCost, unknownCost } from '@/domain/value-objects/cost-value'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'

const basis = (overrides: Partial<ComparisonBasis> = {}): ComparisonBasis => ({
  assumptionHash: 'a'.repeat(64),
  demandHash: 'd'.repeat(64),
  calculationCurrency: 'USD',
  displayCurrency: 'USD',
  workloadSetId: 'set',
  periods: [{ periodId: 'Y1', label: '1년 차', months: 12 }],
  workloadIds: ['chat'],
  pricingCondition: 'on_demand',
  selection: { chat: 'api' },
  costScope: { chat: { token: 'calculated' } },
  ...overrides,
})

const run = (overrides: Partial<RunComparisonFacts> = {}): RunComparisonFacts => ({
  status: 'completed',
  completeness: 'complete',
  basis: basis(),
  engineVersion: 'engine-2',
  prices: { catalogReleaseId: 'p1', publicReleaseId: 'p1', contractReleaseId: null },
  ...overrides,
})

const usd = (amount: string) => calculatedCost(Money.of(Decimal.parse(amount), 'USD'))

describe('저장 비교의 변경 종류(3-4)', () => {
  it('근거 2는 수요·가정·선택·가격의 복합 변경을 각각 기록한다', () => {
    const left = run({
      basis: basis({ basisVersion: 2, selectionHash: 'selection-a', priceHash: 'price-a' }),
    })
    const right = run({
      basis: basis({
        basisVersion: 2,
        selectionHash: 'selection-b',
        priceHash: 'price-b',
        demandHash: 'demand-b',
        assumptionHash: 'assumption-b',
      }),
    })
    expect(changeDimensionsOf(left, right)).toEqual(['price', 'selection', 'assumption'])
    expect(comparisonKindOf(changeDimensionsOf(left, right))).toBe('mixed_change')
    expect(requestedKindIssues('price_refresh', changeDimensionsOf(left, right))).toEqual([
      expect.objectContaining({ code: 'KIND_MISMATCH' }),
    ])
  })

  it('다른 버전의 해시만 남은 실행은 수요 변경으로 추정하지 않고 비교 제한을 기록한다', () => {
    const left = run(),
      right = run({
        basis: basis({
          basisVersion: 2,
          assumptionHash: 'new-definition',
          demandHash: 'new-demand-definition',
        }),
      })
    expect(changeDimensionsOf(left, right)).toEqual([])
    expect(comparabilityIssues(left, right)).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'BASIS_VERSION_MISMATCH' })]),
    )
  })

  it('구형·신형의 공통 저장 사실이 있으면 해시 정의 차이는 변경으로 표시하지 않는다', () => {
    const semantics = {
      demand: 'same-demand',
      selection: 'same-choice',
      price: 'same-price',
      assumption: 'same-assumptions',
    }
    const left = run({ semantics }),
      right = run({
        basis: basis({
          basisVersion: 2,
          assumptionHash: 'other-definition',
          demandHash: 'other-definition',
        }),
        semantics,
      })
    expect(changeDimensionsOf(left, right)).toEqual([])
    expect(comparabilityIssues(left, right)).toEqual([])
  })

  it('공개 가격 버전만 다르면 가격 변경이고, 비교 종류는 price_refresh다', () => {
    // Act
    const dimensions = changeDimensionsOf(
      run(),
      run({ prices: { catalogReleaseId: 'p2', publicReleaseId: 'p2', contractReleaseId: null } }),
    )

    // Assert
    expect(dimensions).toEqual(['price'])
    expect(comparisonKindOf(dimensions)).toBe('price_refresh')
  })

  it('계약 가격 버전만 다르면 가격 변경이다', () => {
    // Act
    const dimensions = changeDimensionsOf(
      run({ prices: { catalogReleaseId: 'c1', publicReleaseId: 'p1', contractReleaseId: 'c1' } }),
      run({ prices: { catalogReleaseId: 'c2', publicReleaseId: 'p1', contractReleaseId: 'c2' } }),
    )

    // Assert
    expect(dimensions).toEqual(['price'])
  })

  it.each([
    [
      '환율·성능·수요 변경(비가격 가정)',
      { assumptionHash: 'b'.repeat(64), demandHash: 'e'.repeat(64) },
      ['assumption'],
      'assumption_change',
    ],
    [
      '선택 조합만 변경',
      { assumptionHash: 'b'.repeat(64), selection: { chat: 'gpu' } },
      ['selection'],
      'deployment_options',
    ],
    [
      '비용 포함 범위 변경',
      { costScope: { chat: { token: 'calculated', software: 'excluded' } } },
      ['cost_scope'],
      'assumption_change',
    ],
  ] as const)('%s은 비가격 변경이다', (_, change, expected, kind) => {
    // Act
    const dimensions = changeDimensionsOf(run(), run({ basis: basis(change) }))

    // Assert
    expect(dimensions).toEqual(expected)
    expect(comparisonKindOf(dimensions)).toBe(kind)
  })

  it('선택 조합을 바꾸면 달라지는 비용 포함 범위는 선택 변경에 포함한다', () => {
    // Act
    const dimensions = changeDimensionsOf(
      run(),
      run({
        basis: basis({
          assumptionHash: 'b'.repeat(64),
          selection: { chat: 'gpu' },
          costScope: { chat: { gpu: 'calculated' } },
        }),
      }),
    )

    // Assert
    expect(dimensions).toEqual(['selection'])
  })

  it('수요 해시가 없는 이전 실행은 가정 변경을 선택 변경으로 추정하지 않는다', () => {
    // Act
    const dimensions = changeDimensionsOf(
      run({ basis: basis({ demandHash: undefined }) }),
      run({ basis: basis({ assumptionHash: 'b'.repeat(64), demandHash: undefined }) }),
    )

    // Assert
    expect(dimensions).toEqual(['assumption'])
  })

  it('엔진이 다르면 엔진 변경이고, 가격과 함께 바뀌면 mixed_change다', () => {
    // Arrange
    const newPrices = { catalogReleaseId: 'p2', publicReleaseId: 'p2', contractReleaseId: null }

    // Act
    const engineOnly = changeDimensionsOf(run(), run({ engineVersion: 'engine-3' }))
    const mixed = changeDimensionsOf(run(), run({ engineVersion: 'engine-3', prices: newPrices }))

    // Assert
    expect(comparisonKindOf(engineOnly)).toBe('engine_change')
    expect(mixed).toEqual(['price', 'engine'])
    expect(comparisonKindOf(mixed)).toBe('mixed_change')
    expect(comparisonKindOf([])).toBeNull()
  })

  it('요청한 종류와 실제 변경이 다르면 KIND_MISMATCH이고, mixed_change는 변경이 있으면 허용한다', () => {
    // Act and Assert
    expect(requestedKindIssues('price_refresh', ['price', 'assumption'])).toEqual([
      {
        code: 'KIND_MISMATCH',
        details: {
          requested: 'price_refresh',
          actual: 'mixed_change',
          dimensions: ['price', 'assumption'],
        },
      },
    ])
    expect(requestedKindIssues('mixed_change', ['price', 'assumption'])).toEqual([])
    expect(requestedKindIssues('mixed_change', [])).toEqual([
      {
        code: 'KIND_MISMATCH',
        details: { requested: 'mixed_change', actual: null, dimensions: [] },
      },
    ])
    expect(requestedKindIssues('price_refresh', ['price'])).toEqual([])
  })
})

describe('저장 비교의 비교 가능성(3-4)', () => {
  it.each([
    ['INCOMPLETE_RESULT', run({ completeness: 'incomplete' })],
    ['BASIS_MISSING', run({ basis: null })],
    ['CURRENCY_MISMATCH', run({ basis: basis({ calculationCurrency: 'KRW' }) })],
    [
      'HORIZON_MISMATCH',
      run({ basis: basis({ periods: [{ periodId: 'Y1', label: '1년 차', months: 6 }] }) }),
    ],
    ['WORKLOAD_SCOPE_MISMATCH', run({ basis: basis({ workloadIds: ['chat', 'agent'] }) })],
  ] as const)('%s이면 비교할 수 없다', (code, target) => {
    // Act
    const issues = comparabilityIssues(run(), target)

    // Assert
    expect(issues.map((issue) => issue.code)).toContain(code)
  })

  it('같은 조건의 완료 실행은 차단 사유가 없다', () => {
    // Act and Assert
    expect(comparabilityIssues(run(), run({ engineVersion: 'engine-3' }))).toEqual([])
  })

  it('원본 실행의 엔진이 현재 엔진과 다르거나 비교 기준이 없으면, 현재 엔진의 비교 기준 실행이 필요하다', () => {
    // Act and Assert
    expect(requiresEngineBaseline(run({ engineVersion: 'engine-1' }), 'engine-2')).toBe(true)
    expect(requiresEngineBaseline(run({ basis: null }), 'engine-2')).toBe(true)
    expect(requiresEngineBaseline(run(), 'engine-2')).toBe(false)
  })
})

describe('저장 비교의 금액 차이(3-4)', () => {
  it('기간·누적 금액의 차이와 증감률을 계산하고, 기준 금액이 0이면 증감률은 적용 불가다', () => {
    // Act
    const result = compareRunAmounts(
      { periods: [{ periodId: 'Y1', label: '1년 차', amount: usd('0') }], cumulative: usd('100') },
      { periods: [{ periodId: 'Y1', label: '1년 차', amount: usd('50') }], cumulative: usd('80') },
    )

    // Assert
    expect(result.periods[0]!.difference).toEqual(usd('50'))
    expect(result.periods[0]!.changeRate.status).toBe('not_applicable')
    expect(result.cumulative.difference).toEqual(usd('-20'))
    expect(result.cumulative.changeRate).toEqual({
      status: 'calculated',
      value: Decimal.parse('-0.2'),
    })
  })

  it('미산정 금액은 차이도 미산정이고, 확인된 부분합으로 차이를 계산하지 않는다', () => {
    // Act
    const result = compareRunAmounts(
      { periods: [], cumulative: usd('100') },
      { periods: [], cumulative: unknownCost('MISSING_PRICE', ['price']) },
    )

    // Assert
    expect(result.cumulative.difference.status).toBe('unknown')
    expect(result.cumulative.changeRate.status).toBe('unknown')
  })

  it('업무별 금액은 대안 누락과 미산정을 구분한다', () => {
    // Act
    const rows = compareWorkloadAmounts(
      [
        { workloadId: 'chat', optionId: 'api', amount: usd('10') },
        { workloadId: 'agent', optionId: 'gpu', amount: usd('20') },
        { workloadId: 'analysis', optionId: 'api', amount: usd('30') },
      ],
      [
        { workloadId: 'chat', optionId: 'api', amount: usd('12') },
        { workloadId: 'agent', optionId: null, amount: null },
        {
          workloadId: 'analysis',
          optionId: 'api',
          amount: unknownCost('MISSING_PRICE', ['price']),
        },
      ],
    )

    // Assert
    expect(rows.map((row) => [row.workloadId, row.status])).toEqual([
      ['chat', 'compared'],
      ['agent', 'option_missing'],
      ['analysis', 'not_estimated'],
    ])
    expect(rows[0]!.difference).toEqual(usd('2'))
    expect(rows[1]!.difference).toBeNull()
  })
})
