import { describe, expect, it } from 'vitest'
import { calculateLaborCostReference } from '@/domain/enterprise/labor-cost-reference'
import { convertDecisionCosts } from '@/domain/enterprise/decision-currency-conversion'
import { laborInput, fxReference, costPeriod } from '../../../support/labor-and-fx'
import { calculatedCost, unknownCost } from '@/domain/value-objects/cost-value'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
const cost = (value: string, currency = 'KRW') =>
  calculatedCost(Money.of(Decimal.parse(value), currency))

describe('공개 임금의 역할별 시간 원가', () => {
  it('월 임금·원문 시간 분모·추가 부담을 한 번 적용하고 실제 급여로 표시하지 않습니다', () => {
    const result = calculateLaborCostReference(laborInput())
    expect(result.hourly.base).toEqual(cost('25000'))
    expect(result.cost.base).toEqual(cost('50000'))
    expect(result.cost.low.status).toBe('unknown')
    expect(result.referencePeriod).toEqual(laborInput().reference.sourcePeriod)
    expect(result.claims).toEqual({ actualSalary: false, cashSavings: false, realizedRoi: false })
    expect(result.syntheticDependency).toBe(true)
  })
  it('DBE-17: 사용자 부담이 이미 포함된 통계에 요청된 부담률을 다시 더하지 않습니다', () => {
    const input = laborInput()
    const result = calculateLaborCostReference({
      ...input,
      reference: { ...input.reference, employerBurden: 'included' },
    })
    expect(result.hourly.base).toEqual(cost('20000'))
    expect(result.cost.base).toEqual(cost('40000'))
    expect(result.appliedBurdenRate).toBe('0')
    expect(result.warnings).toContain('EMPLOYER_BURDEN_ALREADY_INCLUDED')
  })
  it('부담 범위를 모르면 임금 부분합을 유지하되 총 인건비를 확정하지 않습니다', () => {
    const input = laborInput(),
      result = calculateLaborCostReference({ ...input, burdenPolicy: null })
    expect(result.cost.base).toMatchObject({
      status: 'unknown',
      knownPartial: Money.of(Decimal.parse('40000'), 'KRW'),
    })
  })
  it('유급시간·생산시간을 임의 혼용하지 않고 명시한 가정만 적용합니다', () => {
    const input = { ...laborInput(), timeBasis: 'productive' as const }
    expect(calculateLaborCostReference(input).cost.base.status).toBe('unknown')
    const result = calculateLaborCostReference({
      ...input,
      timeConversion: {
        id: 'time-policy',
        contentHash: 'e'.repeat(64),
        sourceRef: 'synthetic://time/1',
        from: 'paid',
        to: 'productive',
        targetShareOfSource: '0.8',
      },
    })
    expect(result.hourly.base).toEqual(cost('31250'))
    expect(result.cost.base).toEqual(cost('62500'))
  })
  it('통계 모집단이나 관측 기간이 다른 근로시간을 임의 결합하지 않습니다', () => {
    const input = laborInput()
    expect(
      calculateLaborCostReference({
        ...input,
        population: { ...input.population, industry: 'manufacturing' },
      }).cost.base.status,
    ).toBe('unknown')
    expect(
      calculateLaborCostReference({
        ...input,
        reference: {
          ...input.reference,
          monthlyHours: { ...input.reference.monthlyHours!, sourcePeriod: costPeriod },
        },
      }).cost.base.status,
    ).toBe('unknown')
    expect(
      calculateLaborCostReference({
        ...input,
        reference: { ...input.reference, monthlyHours: null },
      }).cost.base.status,
    ).toBe('unknown')
  })
  it('명시된 원자료 범위를 유지하며 임의로 ±20%를 만들지 않습니다', () => {
    const input = laborInput(),
      result = calculateLaborCostReference({
        ...input,
        reference: {
          ...input.reference,
          values: { low: '2800000', base: '3200000', high: '4000000' },
          rangeBasis: {
            kind: 'scenario',
            sourceRef: 'synthetic://range/1',
            policyRevisionId: 'range-v1',
          },
        },
      })
    expect(result.cost.low).toEqual(cost('43750'))
    expect(result.cost.high).toEqual(cost('62500'))
    expect(result.rangeMeaning).toBe('scenario')
  })
  it('시간당 단가를 다시 월 근로시간으로 나누지 않습니다', () => {
    const input = laborInput(),
      result = calculateLaborCostReference({
        ...input,
        reference: {
          ...input.reference,
          unit: 'hour',
          monthlyHours: null,
          values: { low: null, base: '20000', high: null },
        },
      })
    expect(result.cost.base).toEqual(cost('50000'))
    expect(() =>
      calculateLaborCostReference({ ...input, reference: { ...input.reference, unit: 'hour' } }),
    ).toThrow()
  })
  it('시간 원가 표시 반올림을 장시간 원가에 다시 곱하지 않습니다', () => {
    const input = laborInput(),
      result = calculateLaborCostReference({
        ...input,
        minutes: '180',
        burdenPolicy: null,
        reference: {
          ...input.reference,
          employerBurden: 'included',
          values: { low: null, base: '1', high: null },
          monthlyHours: { ...input.reference.monthlyHours!, value: '3' },
        },
      })
    expect(result.hourly.base).toEqual(cost('0.333333333333'))
    expect(result.cost.base).toEqual(cost('1'))
  })
  it('잘못된 범위·음수 원량·분모와 가정 계수를 거부하거나 미산정으로 표시합니다', () => {
    const input = laborInput()
    expect(() => calculateLaborCostReference({ ...input, minutes: '-1' })).toThrow()
    expect(() =>
      calculateLaborCostReference({
        ...input,
        reference: {
          ...input.reference,
          values: { low: '4000000', base: '3200000', high: '2800000' },
          rangeBasis: { kind: 'scenario', sourceRef: 'synthetic://range', policyRevisionId: 'v1' },
        },
      }),
    ).toThrow()
    expect(
      calculateLaborCostReference({
        ...input,
        reference: {
          ...input.reference,
          monthlyHours: { ...input.reference.monthlyHours!, value: '0' },
        },
      }).cost.base.status,
    ).toBe('unknown')
    expect(calculateLaborCostReference({ ...input, minutes: null }).cost.base.status).toBe(
      'unknown',
    )
  })
})
describe('고정 기준일의 원통화 비용 환산', () => {
  const lines = [
    { id: 'api', currency: 'USD', cost: cost('10', 'USD') },
    { id: 'labor', currency: 'KRW', cost: cost('50000') },
  ]
  const context = {
    reportingCurrency: 'KRW',
    asOf: '2026-09-25',
    period: costPeriod,
    syntheticDependency: true,
  }
  it('환율이 실제 자료이거나 필요 없어도 합성 비용의 의존은 보존합니다', () => {
    expect(
      convertDecisionCosts({ ...context, lines: [lines[1]!], references: [] }).syntheticDependency,
    ).toBe(true)
    expect(
      convertDecisionCosts({
        ...context,
        lines,
        references: [{ ...fxReference(), syntheticDependency: false }],
      }).syntheticDependency,
    ).toBe(true)
  })
  it('DBE-12: 환율이 없으면 보고통화 총액은 미산정이고 원통화 금액을 유지합니다', () => {
    const result = convertDecisionCosts({ ...context, lines, references: [] })
    expect(result.originalTotals).toEqual({ KRW: cost('50000'), USD: cost('10', 'USD') })
    expect(result.total).toMatchObject({
      status: 'unknown',
      knownPartial: Money.of(Decimal.parse('50000'), 'KRW'),
    })
    expect(result.amount).toBeNull()
  })
  it('정확한 방향·기준일의 환율과 변환 근거를 사용합니다', () => {
    const result = convertDecisionCosts({ ...context, lines, references: [fxReference()] })
    expect(result.total).toEqual(cost('64000'))
    expect(result.amount).toBe('64000')
    expect(result.lines[0]).toMatchObject({
      fxReferenceId: 'usd-krw-fixed',
      converted: cost('14000'),
    })
    expect(result.lines[0]?.evidence?.inputs).toContainEqual({
      name: 'exchangeRate',
      value: '1400',
      unit: 'KRW/USD',
      sourceRef: 'synthetic://fx/1',
    })
  })
  it('다른 날짜·반대 방향·중복 환율을 조용히 선택하지 않습니다', () => {
    for (const references of [
      [],
      [{ ...fxReference(), asOf: '2026-09-24' }],
      [{ ...fxReference(), from: 'KRW', to: 'USD' }],
      [fxReference(), { ...fxReference(), id: 'duplicate' }],
    ])
      expect(convertDecisionCosts({ ...context, lines, references }).amount).toBeNull()
  })
  it('100 JPY 기준 단가를 한 번 정규화하고 음수 credit도 환산합니다', () => {
    const result = convertDecisionCosts({
      ...context,
      lines: [{ id: 'credit', currency: 'JPY', cost: cost('-1000', 'JPY') }],
      references: [{ ...fxReference(), from: 'JPY', baseUnits: '100', quoteAmount: '900' }],
    })
    expect(result.total).toEqual(cost('-9000'))
    expect(result.lines[0]).toMatchObject({ normalizedRate: '9', originalBaseUnits: '100' })
  })
  it('원통화 미산정과 그 부분합을 환산 뒤에도 보존합니다', () => {
    const result = convertDecisionCosts({
      ...context,
      lines: [
        {
          id: 'partial',
          currency: 'USD',
          cost: unknownCost('MISSING_PRICE', ['support'], Money.of(Decimal.parse('10'), 'USD')),
        },
      ],
      references: [fxReference()],
    })
    expect(result.total).toMatchObject({
      status: 'unknown',
      knownPartial: Money.of(Decimal.parse('14000'), 'KRW'),
    })
    expect(result.amount).toBeNull()
  })
  it('중복 비용 행·잘못된 통화·음수 환율과 정밀도 손실을 거부합니다', () => {
    expect(() =>
      convertDecisionCosts({ ...context, lines: [...lines, lines[0]!], references: [] }),
    ).toThrow()
    expect(() =>
      convertDecisionCosts({
        ...context,
        lines: [{ id: 'wrong', currency: 'KRW', cost: cost('10', 'USD') }],
        references: [],
      }),
    ).toThrow()
    expect(() =>
      convertDecisionCosts({
        ...context,
        lines,
        references: [{ ...fxReference(), quoteAmount: '-1' }],
      }),
    ).toThrow()
    expect(
      convertDecisionCosts({
        ...context,
        lines,
        references: [{ ...fxReference(), baseUnits: '3', quoteAmount: '1' }],
      }).amount,
    ).toBeNull()
  })
})
