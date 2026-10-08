import { describe, expect, it } from 'vitest'
import { calculateAssistedOperatingTime } from '@/domain/enterprise/operating-time'
import { validateOperatingModel, type OperatingModel } from '@/domain/enterprise/operating-model'
import { projectThroughput } from '@/domain/goodput/throughput'
import { assumedOutcomeCost, jointRateBounds } from '@/domain/goodput/joint-rate'
import { allocateResourceCost } from '@/domain/enterprise/resource-allocation'
import { evaluateCostLedger } from '@/domain/tca/cost-ledger'
import { Money } from '@/domain/value-objects/money'
import { Decimal } from '@/domain/value-objects/decimal'
import { calculatedCost } from '@/domain/value-objects/cost-value'
import { workInput } from './operating-fixtures'
import { fixture, id, money } from '../tca/ledger-fixture'
import {
  callsOracle,
  laborOracle,
  ledgerOracle,
  rational,
} from '../../../support/enterprise-acceptance/numeric-oracles'

describe('V3 제품 엔진과 독립 정수·유리수 표의 대사', () => {
  it('[EE-CALC-05 EE-DATA-07 EE-VERIFY-04]22k호출·66M입력·11M출력·160000/154800분을 별도 산식으로 대사한다', () => {
    const actual = calculateAssistedOperatingTime(workInput),
      expected = laborOracle(700n)
    expect(actual.calls.toString()).toBe(String(callsOracle.calls))
    expect(actual.inputTokens.toString()).toBe(String(callsOracle.inputTokens))
    expect(actual.outputTokens.toString()).toBe(String(callsOracle.outputTokens))
    expect(actual.baselineMinutes.toString()).toBe(String(expected.baseline))
    expect(actual.alternativeMinutes.toString()).toBe(String(expected.alternative))
    expect(actual.netMinutes.toString()).toBe(String(expected.delta))
    expect(callsOracle.priceWon).toBe(220_000n)
    expect(actual).not.toHaveProperty('uniqueOutcomes')
    expect(actual).not.toHaveProperty('realizedRoi')
  })
  it('[G16] 검수·재시도 변경마다 C(q)의 공수·호출을 다시 계산한다', () => {
    for (const accepted of [600n, 648n, 700n, 950n]) {
      for (const review of [3n, 5n]) {
        const actual = calculateAssistedOperatingTime({
          ...workInput,
          acceptedFraction: rational(accepted, 1000n),
          reviewMinutesPerItem: String(review),
          retryPolicy: { ...workInput.retryPolicy, maxAdditionalAttempts: 2 },
        })
        expect(actual.alternativeMinutes.toString()).toBe(
          String(laborOracle(accepted, review).alternative),
        )
        expect(actual.calls.toString()).toBe('22200')
      }
    }
    expect(laborOracle(648n).delta).toBe(0n)
    expect(laborOracle(648n, 5n).delta).toBe(-40_000n)
  })
  it('[EE-CALC-08]동일1000건의0.9/0.95는850..900경계이며 다른 모집단은 미확인이다', () => {
    const population = {
      populationId: 'cohort',
      definitionRevisionId: id(100),
      period: workInput.demand.period,
      count: '1000',
      unit: 'item' as const,
    }
    const bounded = jointRateBounds({ population, rate: '0.9' }, { population, rate: '0.95' })
    expect(bounded.status).toBe('bounded')
    if (bounded.status !== 'bounded') throw new Error('경계 필요')
    expect(bounded.low.toString()).toBe(rational(900n + 950n - 1000n, 1000n))
    expect(bounded.high.toString()).toBe(rational(900n, 1000n))
    expect(bounded).not.toHaveProperty('jointRate')
    expect(
      jointRateBounds(
        { population, rate: '0.9' },
        {
          population: { ...population, populationId: 'other' },
          rate: '0.95',
        },
      ),
    ).toMatchObject({ status: 'unknown', reasonCode: 'POPULATION_DIFFERENT' })
  })
  it('[EE-CALC-09]A1250·B22000/19와q>0.88의 교차는 독립 유리수다', () => {
    const a = assumedOutcomeCost(calculatedCost(money('10000000')), '10000', '0.8')
    const b = assumedOutcomeCost(calculatedCost(money('11000000')), '10000', '0.95')
    if (a.cost.status !== 'calculated' || b.cost.status !== 'calculated')
      throw new Error('분모 필요')
    expect(a.cost.value.amount.toString()).toBe(rational(10_000_000n, 8000n))
    expect(b.cost.value.amount.toString()).toBe(rational(22_000n, 19n))
    for (const q of [870n, 880n, 890n]) {
      const result = assumedOutcomeCost(
        calculatedCost(money('11000000')),
        '10000',
        rational(q, 1000n),
      )
      if (result.cost.status !== 'calculated') throw new Error('완전 분모 필요')
      expect(result.cost.value.amount.compare(a.cost.value.amount)).toBe(
        q < 880n ? 1 : q === 880n ? 0 : -1,
      )
    }
    expect(assumedOutcomeCost(calculatedCost(money('1')), '0', '0.9').cost.status).toBe(
      'not_applicable',
    )
    expect(assumedOutcomeCost(calculatedCost(money('1')), null, '0.9').cost.status).toBe('unknown')
  })
  it('[T06]신규0가중치는 미배분으로 남고 명시 가중 배부의 합은 정수 원천과 같다', () => {
    const zero = allocateResourceCost(
      money('100'),
      [
        { id: id(71), weight: '0' },
        { id: id(72), weight: '0' },
      ],
      { kind: 'weighted', minorUnit: '1' },
    )
    expect(zero.allocations.map((row) => row.amount.amount.toString())).toEqual(['0', '0'])
    expect(zero.unallocated.amount.toString()).toBe('100')
    const split = allocateResourceCost(
      money('100'),
      [
        { id: id(71), weight: '1' },
        { id: id(72), weight: '2' },
      ],
      { kind: 'weighted', minorUnit: '1' },
    )
    expect(split.allocations.map((row) => row.amount.amount.toString())).toEqual(['33', '67'])
    expect(split.unallocated.amount.toString()).toBe('0')
  })
  it('[G03 G05]scheduling과demand_idle을 개별 손실로 계산하고 관측 유효량에 다시 곱하지 않는다', () => {
    const input = {
      throughputBasis: 'raw_measured' as const,
      value: '100',
      physicalChips: 2,
      hours: '1',
      includedLossDimensions: [],
      factors: [
        { value: '0.8', dimensions: ['scheduling' as const] },
        { value: '0.5', dimensions: ['demand_idle' as const] },
      ],
    }
    const actual = projectThroughput(input)
    expect(actual.quantity.toString()).toBe(String((((100n * 2n * 3600n * 8n) / 10n) * 5n) / 10n))
    expect(actual.includedLossDimensions).toEqual(['scheduling', 'demand_idle'])
    expect(actual.interpretation).toBe('scenario')
    expect(actual).not.toHaveProperty('jointRate')
    expect(() => projectThroughput({ ...input, throughputBasis: 'observed_effective' })).toThrow()
  })
  it('[T08 EE-MODEL-06]54.5M기간비용과82M현금은 다른 인식 축이며 통화 혼합은 미확인이다', () => {
    const f = fixture(),
      period = evaluateCostLedger(f.boundary, f.ledger)
    const cash = evaluateCostLedger({ ...f.boundary, recognitionBasis: 'nominal_cash' }, f.ledger)
    if (period.total.status !== 'calculated' || cash.total.status !== 'calculated')
      throw new Error('완전 비용 필요')
    expect(period.total.value.amount.toString()).toBe(String(ledgerOracle.period))
    expect(cash.total.value.amount.toString()).toBe(String(ledgerOracle.cash))
    const changed = {
      ...f.ledger,
      lines: f.ledger.lines.map((line, index) =>
        index === 0
          ? { ...line, originalAmount: calculatedCost(Money.of(Decimal.parse('12000000'), 'USD')) }
          : line,
      ),
    }
    expect(() => evaluateCostLedger(f.boundary, changed)).toThrow('환산 정책')
    expect(period.claimEligibility.realizedSavings).toBe(false)
  })
  it('[EE-MODEL-07]실행DAG순환·무제한재시도·같은인력용량 복제를 각각 거부한다', () => {
    const model: OperatingModel = {
      scope: workInput.scope,
      period: workInput.demand.period,
      populationId: 'execution',
      steps: [
        {
          id: 'draft',
          executionMode: 'automated',
          predecessorStepIds: [],
          inputUnit: 'item',
          outputUnit: 'item',
          humanMinutesPerItem: '0',
          processingMinutesPerItem: '1',
          waitingMinutesPerItem: '0',
          roleId: null,
          branch: null,
          retryPolicyId: 'retry',
        },
        {
          id: 'review',
          executionMode: 'assist',
          predecessorStepIds: ['draft'],
          inputUnit: 'item',
          outputUnit: 'item',
          humanMinutesPerItem: '3',
          processingMinutesPerItem: '5',
          waitingMinutesPerItem: '2',
          roleId: 'reviewer',
          branch: null,
          retryPolicyId: null,
        },
      ],
      retryPolicies: [workInput.retryPolicy],
      branchGroups: [],
      capacities: [
        {
          id: 'person',
          capacitySourceId: 'one-person-month',
          roleId: 'reviewer',
          availableMinutes: '10000',
        },
      ],
      assignments: [{ stepId: 'review', capacityId: 'person', minutes: '10000' }],
    }
    expect(validateOperatingModel(model).executionOrder).toEqual(['draft', 'review'])
    expect(() =>
      validateOperatingModel({
        ...model,
        steps: [{ ...model.steps[0]!, predecessorStepIds: ['review'] }, model.steps[1]!],
      }),
    ).toThrow()
    expect(() =>
      validateOperatingModel({
        ...model,
        retryPolicies: [{ ...workInput.retryPolicy, maxAdditionalAttempts: Infinity }],
      }),
    ).toThrow()
    expect(() =>
      validateOperatingModel({
        ...model,
        capacities: [...model.capacities, { ...model.capacities[0]!, id: 'copy' }],
      }),
    ).toThrow()
  })
})
