import { describe, expect, it } from 'vitest'
import { createDecisionFactObservation } from '@/domain/enterprise/decision-fact-observation'
import {
  evaluateSupplyChainObservationCosts,
  priceSupplyChainTokens,
} from '@/domain/enterprise/token-supply-chain-cost'
import { makeDecisionFact, factScope } from '../../../support/decision-facts'
import type { DecisionFact } from '@/domain/enterprise/decision-fact'

const period = makeDecisionFact().effectivePeriod
const billing = (key: string, amount: string, extra: Partial<DecisionFact> = {}) =>
  makeDecisionFact({
    sourceRecordKey: key,
    kind: 'billing',
    data: {
      economicEventKey: 'event',
      usageRecordKey: null,
      amount,
      currency: 'USD',
      recognitionBasis: 'period_cost',
      chargeType: amount.startsWith('-') ? 'credit' : 'usage',
      estimated: false,
      paidAt: null,
    },
    ...extra,
  } as Partial<DecisionFact>)
const outcome = (joint: string | null = '2', basis = 'direct_joint') =>
  makeDecisionFact({
    sourceRecordKey: 'outcome',
    kind: 'outcome',
    data: {
      definitionKey: 'completion',
      populationId: 'roots',
      populationCount: '4',
      eligibleCount: '4',
      completedCount: '4',
      missingCount: '0',
      qualityPassedCount: joint === '0' ? '0' : '3',
      sloPassedCount: joint === '0' ? '0' : '3',
      jointPassedCount: basis === 'marginal_only' ? null : joint,
      jointBasis: basis,
      latencyP95Ms: '100',
      sampleMethod: 'full_population',
    },
  } as Partial<DecisionFact>)
const observation = (records: readonly DecisionFact[]) =>
  createDecisionFactObservation({
    context: {
      ...factScope,
      serviceKey: 'support',
      period,
      populationId: 'roots',
      cohortId: 'october',
      configurationKey: 'config/v1',
      definitionKey: 'completion',
      unit: 'request',
    },
    records,
    selectedAttempts: [],
    tokenSemantics: [],
  })
const ref = (f: DecisionFact) => ({
  sourceId: f.sourceId,
  sourceRecordKey: f.sourceRecordKey,
  sourceRevision: f.sourceRevision,
  payloadHash: f.payloadHash,
})
const calculate = (records: readonly DecisionFact[], changes = {}) =>
  evaluateSupplyChainObservationCosts({
    observation: observation(records),
    currency: 'USD',
    costBasis: 'period_cost',
    adjustmentPolicy: 'separate_events',
    eventRelations: [],
    additionalComponents: [],
    missingComponents: [],
    ...changes,
  })

describe('전체 청구와 같은 집단의 직접 공동 결과 원가', () => {
  it('trace 없는 확인 청구와 credit은 5USD이며 직접 joint 2건당 2.5USD입니다', () => {
    expect(
      calculate([billing('invoice', '5.5'), billing('credit', '-0.5'), outcome()]),
    ).toMatchObject({
      valueStatus: 'calculated',
      knownSubtotal: '5',
      totalCost: '5',
      jointAccepted: '2',
      unitCost: '2.5',
      attribution: 'partial',
    })
  })
  it('joint 0을 요청 수로 대체하지 않습니다', () => {
    expect(calculate([billing('invoice', '5'), outcome('0')])).toMatchObject({
      totalCost: '5',
      unitCost: null,
      denominatorReason: 'ZERO_ACCEPTED_DENOMINATOR',
    })
  })
  it('주변 합격률이나 합성 가정 joint를 직접 관측으로 만들지 않습니다', () => {
    for (const basis of ['marginal_only', 'assumed_joint']) {
      expect(calculate([billing('invoice', '5'), outcome('2', basis)])).toMatchObject({
        totalCost: '5',
        jointAccepted: null,
        unitCost: null,
        denominatorReason: 'DIRECT_JOINT_REQUIRED',
      })
    }
  })
  it('같은 fact 재전송은 비용을 늘리지 않습니다', () => {
    const invoice = billing('invoice', '5')
    expect(calculate([invoice, invoice, outcome()]).totalCost).toBe('5')
  })
  it('서로 다른 원천의 같은 사건 키는 명시 대사 전 합산하지 않습니다', () => {
    const invoice = billing('invoice', '5.5')
    const estimate = billing('estimate', '5.7', {
      sourceId: 'gateway',
      data: { ...invoice.data, amount: '5.7', estimated: true },
    } as Partial<DecisionFact>)
    expect(calculate([invoice, estimate, outcome()])).toMatchObject({
      valueStatus: 'partial',
      totalCost: null,
      knownSubtotal: '5.5',
    })
    expect(
      calculate([invoice, estimate, outcome()], {
        eventRelations: [{ refs: [ref(invoice), ref(estimate)], relation: 'same_event' }],
      }),
    ).toMatchObject({ totalCost: '5.5', reconciliationDelta: '-0.2' })
  })
  it('같은 키라도 별도 실제 청구 사건으로 확인되면 모두 셉니다', () => {
    const a = billing('invoice-a', '3')
    const b = billing('invoice-b', '2', { sourceId: 'other-provider' })
    expect(
      calculate([a, b, outcome()], {
        eventRelations: [{ refs: [ref(a), ref(b)], relation: 'different_event' }],
      }).totalCost,
    ).toBe('5')
  })
  it('대사되지 않은 두 확인 청구를 부분합으로도 중복 합산하지 않습니다', () => {
    expect(
      calculate([billing('a', '5'), billing('b', '5', { sourceId: 'other-provider' }), outcome()]),
    ).toMatchObject({ knownSubtotal: null, totalCost: null, valueStatus: 'unknown' })
  })
  it('미확인 검수비는 부분합과 완전 총액을 구분합니다', () => {
    expect(
      calculate([billing('invoice', '5'), outcome()], {
        missingComponents: ['human_review'],
      }),
    ).toMatchObject({ knownSubtotal: '5', totalCost: null, unitCost: null, valueStatus: 'partial' })
  })
  it('이미 net 청구에 포함된 credit을 다시 빼지 않습니다', () => {
    expect(
      calculate([billing('invoice', '5'), billing('credit', '-0.5'), outcome()], {
        adjustmentPolicy: 'included_in_billed',
      }).totalCost,
    ).toBe('5')
  })
  it('미확인 예상 credit으로 확인 청구액을 줄이지 않습니다', () => {
    const credit = billing('credit', '-0.5')
    const assumed = makeDecisionFact({
      ...credit,
      data: { ...credit.data, estimated: true },
    } as Partial<DecisionFact>)
    expect(calculate([billing('invoice', '5.5'), assumed, outcome()])).toMatchObject({
      totalCost: null,
      knownSubtotal: '5.5',
      valueStatus: 'partial',
    })
  })
  it('하나의 고정 사건을 대사 목록에서 두 번 참조할 수 없습니다', () => {
    const invoice = billing('invoice', '5')
    expect(() =>
      calculate([invoice, outcome()], {
        eventRelations: [{ refs: [ref(invoice), ref(invoice)], relation: 'same_event' }],
      }),
    ).toThrow()
  })
  it('미대사 invoice·estimate와 예상 credit은 확인 부분합을 줄이지 않습니다', () => {
    const invoice = billing('invoice', '5.5')
    const estimate = billing('estimate', '5.7', {
      sourceId: 'gateway',
      data: { ...invoice.data, amount: '5.7', estimated: true },
    } as Partial<DecisionFact>)
    const credit = billing('credit', '-0.5')
    const assumed = makeDecisionFact({
      ...credit,
      data: { ...credit.data, estimated: true },
    } as Partial<DecisionFact>)
    expect(calculate([invoice, estimate, assumed, outcome()])).toMatchObject({
      totalCost: null,
      knownSubtotal: '5.5',
      valueStatus: 'partial',
    })
  })
  it('미대사 사건의 여러 원천 credit은 부분합에서도 중복 차감하지 않습니다', () => {
    const invoice = billing('invoice', '5.5')
    const a = billing('credit-a', '-0.5')
    const b = billing('credit-b', '-0.5', { sourceId: 'other-provider' })
    expect(
      calculate([invoice, a, b, outcome()], {
        eventRelations: [{ refs: [ref(invoice), ref(a), ref(b)], relation: 'unresolved' }],
      }),
    ).toMatchObject({ totalCost: null, knownSubtotal: '5.5', valueStatus: 'partial' })
  })
  it('전체 청구를 표본의 joint 분모로 나누지 않습니다', () => {
    const result = outcome()
    for (const sampleMethod of ['sampled', 'synthetic_sample']) {
      const sample = makeDecisionFact({
        ...result,
        data: { ...result.data, sampleMethod },
      } as Partial<DecisionFact>)
      expect(calculate([billing('invoice', '5'), sample])).toMatchObject({
        totalCost: '5',
        jointAccepted: '2',
        unitCost: null,
        denominatorReason: 'OUTCOME_POPULATION_COVERAGE_UNCONFIRMED',
      })
    }
  })
  it('basis와 통화를 다른 합계에 섞지 않습니다', () => {
    const row = billing('invoice', '5')
    const cash = billing('cash', '5', {
      data: { ...row.data, recognitionBasis: 'cash' },
    } as Partial<DecisionFact>)
    expect(calculate([row, cash, outcome()]).totalCost).toBe('5')
    expect(calculate([row, outcome()], { currency: 'KRW' })).toMatchObject({
      totalCost: null,
      nativeSubtotals: [{ currency: 'USD', amount: '5' }],
    })
  })
})

describe('cache와 reasoning의 포함 관계 과금', () => {
  const price = {
    currency: 'KRW',
    unit: 'per_1000_tokens' as const,
    input: '2',
    cacheRead: '0.5',
    cacheWrite: null,
    output: '4',
    reasoning: null,
  }
  const tokens = {
    inputTotal: '1000',
    outputTotal: '500',
    cacheRead: '400',
    cacheWrite: '0',
    reasoning: '200',
    cacheIncludedInInput: true,
    reasoningIncludedInOutput: true,
  }
  it('포함된 cache와 reasoning을 중복 청구하지 않습니다', () => {
    expect(priceSupplyChainTokens(tokens, price)).toMatchObject({
      valueStatus: 'calculated',
      amount: '3.4',
      currency: 'KRW',
    })
  })
  it('총 input을 초과한 cache는 거부합니다', () => {
    expect(() => priceSupplyChainTokens({ ...tokens, cacheRead: '1001' }, price)).toThrow()
  })
  it('출력에 포함된 reasoning이 total을 넘으면 거부합니다', () => {
    expect(() => priceSupplyChainTokens({ ...tokens, reasoning: '501' }, price)).toThrow()
  })
  it('포함 관계가 없으면 세부 과금 총액은 미확인입니다', () => {
    expect(priceSupplyChainTokens({ ...tokens, cacheIncludedInInput: null }, price)).toMatchObject({
      valueStatus: 'unknown',
      amount: null,
    })
  })
  it('cache write의 포함과 추가 부과를 read와 별도로 계산합니다', () => {
    const p = { ...price, cacheWrite: '1' }
    expect(
      priceSupplyChainTokens({ ...tokens, cacheWrite: '100', cacheWriteIncludedInInput: false }, p)
        .amount,
    ).toBe('3.5')
    expect(
      priceSupplyChainTokens({ ...tokens, cacheWrite: '100', cacheWriteIncludedInInput: true }, p)
        .amount,
    ).toBe('3.3')
    expect(
      priceSupplyChainTokens({ ...tokens, cacheWrite: '100', cacheWriteIncludedInInput: null }, p)
        .amount,
    ).toBeNull()
  })
  it('100k input/80k cache·20k output/reasoning10k는 0.216USD입니다', () => {
    expect(
      priceSupplyChainTokens(
        {
          ...tokens,
          inputTotal: '100000',
          cacheRead: '80000',
          outputTotal: '20000',
          reasoning: '10000',
        },
        {
          ...price,
          currency: 'USD',
          unit: 'per_million_tokens',
          input: '0.8',
          cacheRead: '0.1',
          output: '9.6',
        },
      ).amount,
    ).toBe('0.216')
  })
  it('양수 사용량의 미확인 단가를 알려진 0원으로 채우지 않습니다', () => {
    const missingPrice = { ...price, input: null, output: null, cacheRead: null }
    expect(priceSupplyChainTokens(tokens, missingPrice)).toMatchObject({
      valueStatus: 'unknown',
      amount: null,
      knownSubtotal: null,
    })
    expect(
      priceSupplyChainTokens(
        { ...tokens, inputTotal: '0', outputTotal: '0', cacheRead: '0', reasoning: '0' },
        missingPrice,
      ),
    ).toMatchObject({
      valueStatus: 'calculated',
      amount: '0',
    })
  })
})
