import { describe, expect, it } from 'vitest'
import {
  actualPeriodIssues,
  compareBudgetActuals,
  type ActualCostLine,
  type ActualCoverage,
  type BudgetActualsInput,
} from '@/domain/platform/billing/budget-actuals'
import type { ProjectMappingRule } from '@/domain/platform/billing/project-mapping'

const RULE: ProjectMappingRule = {
  id: 'm1',
  provider: 'openai',
  externalAccountId: 'org-acme',
  dimensionType: 'project',
  dimensionId: 'proj_alpha',
  projectId: 'P1',
  validFrom: '2026-07-01',
  validUntil: null,
}
const cover = (
  rangeStart: string,
  rangeEnd: string,
  importId: string,
  completeness: 'complete' | 'partial' = 'complete',
): ActualCoverage => ({
  provider: 'openai',
  externalAccountId: 'org-acme',
  rangeStart,
  rangeEnd,
  importId,
  completeness,
})
const cost = (
  periodStart: string,
  periodEnd: string,
  amount: string,
  overrides: Partial<ActualCostLine> = {},
): ActualCostLine => ({
  provider: 'openai',
  externalAccountId: 'org-acme',
  periodStart,
  periodEnd,
  externalProjectId: 'proj_alpha',
  workspaceId: null,
  component: 'charge',
  currency: 'USD',
  amount,
  ...overrides,
})
/** 하루 단위 포인터를 [start, end) 날짜마다 만든다. */
function dailyCover(start: string, end: string, importId: string): ActualCoverage[] {
  const days: ActualCoverage[] = []
  for (let day = Date.parse(`${start}T00:00:00Z`); day < Date.parse(`${end}T00:00:00Z`);) {
    const next = day + 86_400_000
    days.push(
      cover(
        new Date(day).toISOString().slice(0, 10),
        new Date(next).toISOString().slice(0, 10),
        importId,
      ),
    )
    day = next
  }
  return days
}

const JULY_AUGUST: BudgetActualsInput = {
  today: '2026-10-01',
  projectId: 'P1',
  budgetCurrency: 'USD',
  periods: [
    { periodId: 'm1', label: 'M1', start: '2026-07-01', end: '2026-08-01', budget: '100' },
    { periodId: 'm2', label: 'M2', start: '2026-08-01', end: '2026-09-01', budget: '0' },
  ],
  scope: { components: ['charge', 'credit'], coverage: 'full' },
  conversion: null,
  rules: [RULE],
  coverage: [cover('2026-07-01', '2026-08-01', 'I1'), cover('2026-08-01', '2026-09-01', 'I2')],
  lines: [
    cost('2026-07-01', '2026-08-01', '90'),
    cost('2026-07-01', '2026-08-01', '9', { component: 'tax' }),
    cost('2026-07-01', '2026-08-01', '-10', { component: 'credit' }),
    cost('2026-07-01', '2026-08-01', '-1', { component: 'refund' }),
    cost('2026-07-01', '2026-08-01', '50', { externalProjectId: 'proj_beta' }),
    cost('2026-08-01', '2026-09-01', '12.5'),
  ],
}

describe('예산 기간과 달력 날짜의 대응(2C 7-8, Test 7.22)', () => {
  it('승인 예산의 모든 기간을 1번씩 겹치지 않는 [시작, 종료) 날짜로 지정해야 하며, Y1을 임의 연도로 해석하지 않는다', () => {
    // Arrange
    const ids = ['y1', 'y2']
    const valid = [
      { periodId: 'y1', start: '2027-01-01', end: '2028-01-01' },
      { periodId: 'y2', start: '2028-01-01', end: '2029-01-01' },
    ]

    // Act
    const results = [
      actualPeriodIssues(ids, valid),
      actualPeriodIssues(ids, [valid[0]!]),
      actualPeriodIssues(ids, [
        ...valid,
        { periodId: 'y3', start: '2029-01-01', end: '2030-01-01' },
      ]),
      actualPeriodIssues(ids, [valid[0]!, valid[0]!, valid[1]!]),
      actualPeriodIssues(ids, [
        valid[0]!,
        { periodId: 'y2', start: '2027-12-01', end: '2029-01-01' },
      ]),
      actualPeriodIssues(ids, [
        valid[0]!,
        { periodId: 'y2', start: '2028-01-01', end: '2028-01-01' },
      ]),
      actualPeriodIssues(ids, [valid[0]!, { periodId: 'y2', start: 'Y2', end: '2029-01-01' }]),
      actualPeriodIssues(ids, [
        valid[0]!,
        { periodId: 'y2', start: '2028-01-01', end: '2031-01-01' },
      ]),
    ]

    // Assert
    expect(results.map((issues) => issues.map(({ code }) => code))).toEqual([
      [],
      ['PERIOD_MISSING'],
      ['PERIOD_UNKNOWN'],
      ['PERIOD_DUPLICATE'],
      ['PERIOD_OVERLAP'],
      ['PERIOD_DATE_INVALID'],
      ['PERIOD_DATE_INVALID'],
      ['PERIOD_TOO_LONG'],
    ])
  })
})

describe('예산 대비 실적(2C 7-8, Test 7.22)', () => {
  it('완료한 기간은 선택한 구성 요소(세금·환불 제외, 크레딧 포함)만 합산해 차이와 증감률을 계산하고, 예산 0은 증감률을 적용하지 않으며, 미배분 금액을 따로 반환한다', () => {
    // Act
    const result = compareBudgetActuals(JULY_AUGUST)

    // Assert
    expect(result.periods).toEqual([
      {
        periodId: 'm1',
        label: 'M1',
        start: '2026-07-01',
        end: '2026-08-01',
        status: 'complete',
        budget: '100',
        actuals: [{ currency: 'USD', amount: '80' }],
        converted: '80',
        difference: '-20',
        changeRate: '-0.2',
        missingDays: 0,
        reasons: [],
      },
      expect.objectContaining({
        status: 'complete',
        budget: '0',
        converted: '12.5',
        difference: '12.5',
        changeRate: null,
        reasons: ['BUDGET_ZERO'],
      }),
    ])
    expect(result.total).toEqual({
      budget: '100',
      converted: '92.5',
      difference: '-7.5',
      changeRate: '-0.075',
      reasons: [],
    })
    expect(result.unallocated).toEqual([{ currency: 'USD', amount: '50' }])
    expect(result.importIds).toEqual(['I1', 'I2'])
    expect(result.originalCurrencies).toEqual(['USD'])
    expect(result.completeness).toBe('complete')
  })

  it('진행 중인 기간은 들어온 날까지의 실적만 표시하고 차이를 계산하지 않으며, 빠진 날·부분 배치·미래·매핑 없는 기간은 0원으로 채우지 않는다', () => {
    // Arrange
    const input: BudgetActualsInput = {
      ...JULY_AUGUST,
      today: '2026-10-03',
      periods: [
        { periodId: 'jun', label: '6월', start: '2026-06-01', end: '2026-07-01', budget: '10' },
        { periodId: 'sep', label: '9월', start: '2026-09-01', end: '2026-10-01', budget: '50' },
        { periodId: 'oct', label: '10월', start: '2026-10-01', end: '2026-11-01', budget: '80' },
        { periodId: 'nov', label: '11월', start: '2026-11-01', end: '2026-12-01', budget: '80' },
      ],
      coverage: [
        ...dailyCover('2026-09-01', '2026-09-30', 'I3').filter(
          ({ rangeStart }) => rangeStart !== '2026-09-10',
        ),
        cover('2026-09-10', '2026-09-11', 'I4', 'partial'),
        ...dailyCover('2026-10-01', '2026-10-03', 'I5'),
      ],
      lines: [
        cost('2026-09-01', '2026-09-02', '10'),
        cost('2026-09-10', '2026-09-11', '5'),
        cost('2026-10-01', '2026-10-02', '7'),
      ],
    }

    // Act
    const result = compareBudgetActuals(input)

    // Assert
    expect(
      result.periods.map(({ periodId, status, converted, difference, missingDays, reasons }) => ({
        periodId,
        status,
        converted,
        difference,
        missingDays,
        reasons,
      })),
    ).toEqual([
      {
        periodId: 'jun',
        status: 'no_data',
        converted: null,
        difference: null,
        missingDays: 0,
        reasons: ['NO_MAPPING'],
      },
      {
        periodId: 'sep',
        status: 'partial_data',
        converted: '15',
        difference: null,
        missingDays: 1,
        reasons: ['MISSING_DAYS', 'PARTIAL_IMPORT'],
      },
      {
        periodId: 'oct',
        status: 'in_progress',
        converted: '7',
        difference: null,
        missingDays: 0,
        reasons: ['IN_PROGRESS'],
      },
      {
        periodId: 'nov',
        status: 'future',
        converted: null,
        difference: null,
        missingDays: 0,
        reasons: ['FUTURE'],
      },
    ])
    expect(result.total).toEqual({
      budget: '220',
      converted: '22',
      difference: null,
      changeRate: null,
      reasons: ['NO_MAPPING', 'MISSING_DAYS', 'PARTIAL_IMPORT', 'IN_PROGRESS', 'FUTURE'],
    })
    expect(result.importIds).toEqual(['I3', 'I4', 'I5'])
    expect(result.completeness).toBe('partial')
  })

  it('진행 중인 기간에 들어온 자료가 하나도 없으면 실적을 0원이 아닌 자료 없음으로 표시하고, 완료한 기간의 확정 자료에 행이 없으면 0원이다', () => {
    // Act
    const result = compareBudgetActuals({
      ...JULY_AUGUST,
      today: '2026-08-10',
      coverage: [cover('2026-07-01', '2026-08-01', 'I1')],
      lines: [],
    })

    // Assert
    expect(
      result.periods.map(({ status, actuals, converted, reasons }) => ({
        status,
        actuals,
        converted,
        reasons,
      })),
    ).toEqual([
      { status: 'complete', actuals: [], converted: '0', reasons: [] },
      {
        status: 'in_progress',
        actuals: [],
        converted: null,
        reasons: ['MISSING_DAYS', 'IN_PROGRESS'],
      },
    ])
  })

  it('사용량 추정 비용은 차이를 계산하되 추정 표시를 붙이고, 자료가 없는 기간에는 붙이지 않는다', () => {
    // Act
    const result = compareBudgetActuals({ ...JULY_AUGUST, estimated: true })
    const empty = compareBudgetActuals({ ...JULY_AUGUST, estimated: true, coverage: [], lines: [] })

    // Assert
    expect(result.periods[0]).toMatchObject({ difference: '-20', reasons: ['ESTIMATED'] })
    expect(result.total).toMatchObject({ difference: '-7.5', reasons: ['ESTIMATED'] })
    expect(empty.periods[0]).toMatchObject({ status: 'no_data', reasons: ['NO_DATA'] })
  })

  it('다른 통화는 고정한 환율로만 환산하고, 일부 비용 범위와 기간 경계를 넘는 월 자료는 같은 범위의 실적으로 비교하지 않는다', () => {
    // Act
    const converted = compareBudgetActuals({
      ...JULY_AUGUST,
      budgetCurrency: 'KRW',
      conversion: { from: 'USD', to: 'KRW', rate: '1400' },
    })
    const mismatch = compareBudgetActuals({ ...JULY_AUGUST, budgetCurrency: 'KRW' })
    const partialScope = compareBudgetActuals({
      ...JULY_AUGUST,
      scope: { components: ['charge'], coverage: 'partial' },
    })
    const grain = compareBudgetActuals({
      ...JULY_AUGUST,
      periods: [
        { periodId: 'q', label: 'Q', start: '2026-07-15', end: '2026-08-15', budget: '100' },
      ],
    })

    // Assert
    expect(converted.periods[0]).toMatchObject({
      actuals: [{ currency: 'USD', amount: '80' }],
      converted: '112000',
      difference: '111900',
    })
    expect(mismatch.periods[0]).toMatchObject({
      actuals: [{ currency: 'USD', amount: '80' }],
      converted: null,
      difference: null,
      reasons: ['CURRENCY_MISMATCH'],
    })
    expect(partialScope.periods[0]).toMatchObject({
      status: 'complete',
      converted: '90',
      difference: null,
      changeRate: null,
      reasons: ['SCOPE_PARTIAL'],
    })
    expect(grain.periods[0]).toMatchObject({
      converted: null,
      difference: null,
      reasons: ['GRAIN_MISMATCH'],
    })
  })
})
