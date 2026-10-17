import { expect, it } from 'vitest'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import { calculatedCost, unknownCost } from '@/domain/value-objects/cost-value'
import {
  evaluateDecisionAxisPoint,
  type DecisionAxisComponentScope,
} from '@/domain/enterprise/decision-multi-axis-sensitivity'
import { sensitivityModel, sensitivityAlternative } from '../../../support/decision-sensitivity'
import { calculateDecisionAxisSensitivity } from '@/domain/enterprise/decision-axis-sensitivity-search'

const won = (v: string) => Money.of(Decimal.parse(v), 'KRW')
function model() {
  const m = sensitivityModel()
  return {
    ...m,
    demandMultiplier: '1',
    segments: m.segments.map((s) => ({
      ...s,
      alternatives: s.alternatives.map((a, index) => ({
        ...sensitivityAlternative(a.id, index ? '5' : '10', '0', '0'),
        operating: {
          ...a.operating!,
          assumptions: { ...a.operating!.assumptions, reviewMinutesPerItem: index ? '2' : '1' },
          inputPricePerMillion: won(index ? '5' : '10'),
          outputPricePerMillion: won('0'),
          humanPricePerMinute: won('20'),
        },
      })),
    })),
  }
}
const scope: DecisionAxisComponentScope = {
  fixedUsdFxRate: '10',
  usdTokenComponents: [
    { alternativeId: 'baseline', input: { amount: '1', unitQuantity: '1000000' }, output: null },
  ],
  gpuAlternativeIds: [],
  gpuCapacity: [],
}
const scenario = {
  id: '명시-가정',
  demand: '10',
  wageMultiplier: '1',
  usdFxRate: '20',
  gpuUtilization: null,
}
it('가정 조합은 명시한 독립점만 계산하며 점 사이 교차나 연속 구간을 만들지 않습니다', () => {
  const result = calculateDecisionAxisSensitivity(model(), scope, 'baseline', {
    axis: 'assumption_scenarios',
    values: [],
    searchResolution: null,
    scenarios: [
      { ...scenario, id: '낮음' },
      { ...scenario, id: '높음', wageMultiplier: '2' },
    ],
    baseScenario: scenario,
    min: null,
    max: null,
  })
  expect(result.points.map((p) => p.value)).toEqual(['0', '1'])
  expect(result.feasibleSegments).toEqual([])
  expect(result.pairs.every((p) => p.events.length === 0)).toBe(true)
})
it('임금 교차점은 반올림한 표시값이 아니라 같은 고정 비용 계산을 다시 실행해 찾습니다', () => {
  const result = calculateDecisionAxisSensitivity(model(), scope, 'baseline', {
    axis: 'wage_multiplier',
    values: ['0.1', '1'],
    searchResolution: '0.001',
    scenarios: [],
    baseScenario: { ...scenario, usdFxRate: null },
    min: '0.1',
    max: '1',
  })
  const event = result.pairs[0]!.events.find((e) => e.kind === 'crossing')!
  // 고정 10건의 직접비: 기준 100+200w, 대안 50+400w이므로 w=0.25입니다.
  expect(Decimal.parse(event.lower).compare(Decimal.parse('0.25'))).toBeLessThanOrEqual(0)
  expect(Decimal.parse(event.upper).compare(Decimal.parse('0.25'))).toBeGreaterThanOrEqual(0)
  expect(
    Decimal.parse(event.upper).minus(Decimal.parse(event.lower)).compare(Decimal.parse('0.001')),
  ).toBeLessThanOrEqual(0)
})
it('숫자 축의 경계에서 비용이 같아지는 접점을 누락하지 않습니다', () => {
  const result = calculateDecisionAxisSensitivity(model(), scope, 'baseline', {
    axis: 'wage_multiplier',
    values: ['0.25', '1'],
    searchResolution: '0.001',
    scenarios: [],
    baseScenario: { ...scenario, usdFxRate: null },
    min: '0.25',
    max: '1',
  })
  expect(result.pairs[0]!.status).toBe('contact')
  expect(result.pairs[0]!.events[0]).toMatchObject({
    kind: 'contact',
    value: '0.25',
    lower: '0.25',
    upper: '0.25',
  })
})
it('USD API 부분만 환율을 바꾸며 KRW 임금과 KRW API 가격 및 원본 모델은 보존합니다', () => {
  const original = model()
  const rows = evaluateDecisionAxisPoint(original, scope, scenario, 'baseline')
  expect(rows[0]!.cost).toEqual(calculatedCost(won('400')))
  expect(rows[1]!.cost).toEqual(calculatedCost(won('450')))
  expect(original.segments[0]!.alternatives[0]!.operating!.inputPricePerMillion).toEqual(won('10'))
  expect(original.segments[0]!.alternatives[0]!.operating!.humanPricePerMinute).toEqual(won('20'))
})
it('임금 축은 동일 고정 공수의 인건비만 바꾸고 API 비용은 유지합니다', () => {
  const rows = evaluateDecisionAxisPoint(
    model(),
    scope,
    { ...scenario, usdFxRate: '10', wageMultiplier: '2' },
    'baseline',
  )
  expect(rows[0]!.cost).toEqual(calculatedCost(won('500')))
  expect(rows[1]!.cost).toEqual(calculatedCost(won('850')))
})
it('GPU 가격·청구시간만으로 처리 용량을 만들지 않고 명시 용량 미달은 미산정으로 남깁니다', () => {
  const original = model()
  const m = {
    ...original,
    segments: original.segments.map((s) => ({
      ...s,
      alternatives: s.alternatives.map((a, i) =>
        i ? { ...a, id: 'gpu', operating: null, fixedCash: null, capacity: 'unknown' as const } : a,
      ),
    })),
  }
  const base = { ...scope, gpuAlternativeIds: ['gpu'] }
  expect(
    evaluateDecisionAxisPoint(m, base, { ...scenario, gpuUtilization: '0.2' }, 'baseline')[1]!.cost,
  ).toMatchObject({ status: 'unknown', reasonCode: 'GPU_CAPACITY_UNCONFIRMED' })
  const capacity = {
    ...base,
    gpuCapacity: [
      {
        alternativeId: 'gpu',
        period: m.template.demand.period,
        unit: 'request',
        instanceCount: '1',
        availableHours: '1',
        throughputPerInstanceHour: '100',
        sourcePin: { id: '명시-용량-정책', payloadHash: 'a'.repeat(64) },
        fixedCost: calculatedCost(won('1000')),
        usdCost: Money.of(Decimal.parse('80'), 'USD'),
        usdFixedRate: '10',
        usdComponentStatus: 'known' as const,
        laborComponentStatus: 'known' as const,
        costScopeCompatible: true,
        laborCost: won('100'),
      },
    ],
  }
  expect(
    evaluateDecisionAxisPoint(m, capacity, { ...scenario, gpuUtilization: '0.05' }, 'baseline')[1]!
      .cost,
  ).toMatchObject({ status: 'unknown', reasonCode: 'CAPACITY_EXCEEDED' })
  expect(
    evaluateDecisionAxisPoint(
      m,
      capacity,
      { ...scenario, usdFxRate: '10', gpuUtilization: '0.1' },
      'baseline',
    )[1]!.cost,
  ).toEqual(calculatedCost(won('1000')))
  expect(
    evaluateDecisionAxisPoint(
      m,
      capacity,
      { ...scenario, usdFxRate: '10', gpuUtilization: '0.2' },
      'baseline',
    )[1]!.cost,
  ).toEqual(calculatedCost(won('1000')))
})

it('GPU의 별도 고정 환율을 보존하고 FX를 바꾸지 않은 가정은 과거 비용을 다시 환산하지 않습니다', () => {
  const original = model()
  const m = {
    ...original,
    segments: original.segments.map((s) => ({
      ...s,
      alternatives: s.alternatives.map((a, i) =>
        i ? { ...a, id: 'gpu', operating: null, fixedCash: null, capacity: 'unknown' as const } : a,
      ),
    })),
  }
  const scoped: DecisionAxisComponentScope = {
    ...scope,
    gpuAlternativeIds: ['gpu'],
    gpuCapacity: [
      {
        alternativeId: 'gpu',
        period: m.template.demand.period,
        unit: 'request',
        instanceCount: '1',
        availableHours: '1',
        throughputPerInstanceHour: '100',
        sourcePin: { id: '고정-용량', payloadHash: 'a'.repeat(64) },
        fixedCost: calculatedCost(won('1000')),
        usdCost: Money.of(Decimal.parse('80'), 'USD'),
        usdFixedRate: '5',
        usdComponentStatus: 'known',
        laborCost: won('100'),
        laborComponentStatus: 'known',
        costScopeCompatible: true,
      },
    ],
  }
  expect(
    evaluateDecisionAxisPoint(
      m,
      scoped,
      { ...scenario, usdFxRate: null, gpuUtilization: '0.1' },
      'baseline',
    )[1]!.cost,
  ).toEqual(calculatedCost(won('1000')))
  expect(
    evaluateDecisionAxisPoint(
      m,
      scoped,
      { ...scenario, usdFxRate: '20', gpuUtilization: '0.1' },
      'baseline',
    )[1]!.cost,
  ).toEqual(calculatedCost(won('2200')))
  expect(
    evaluateDecisionAxisPoint(
      m,
      { ...scoped, gpuCapacity: [{ ...scoped.gpuCapacity[0]!, costScopeCompatible: false }] },
      { ...scenario, gpuUtilization: '0.1' },
      'baseline',
    )[1]!.cost,
  ).toMatchObject({ status: 'unknown', reasonCode: 'GPU_COST_SCOPE_MISMATCH' })
  const partial = evaluateDecisionAxisPoint(
    m,
    {
      ...scoped,
      gpuCapacity: [
        {
          ...scoped.gpuCapacity[0]!,
          fixedCost: unknownCost('MISSING_OTHER_COSTS', ['other_costs'], won('1000')),
          costScopeCompatible: false,
        },
      ],
    },
    { ...scenario, gpuUtilization: '0.1' },
    'baseline',
  )[1]!
  expect(partial.cost).toMatchObject({ status: 'unknown', knownPartial: won('2200') })
  expect(partial.costComparison).toBe('unknown')
  expect(partial.capacity).toBe('feasible')
})
