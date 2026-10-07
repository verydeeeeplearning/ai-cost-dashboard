import { describe, expect, it } from 'vitest'
import {
  compareActualCost,
  decomposeVariance,
  laborTimeChange,
} from '@/domain/enterprise/actuals-comparison'
import { reconcileValueClaims, roiOf, reviewValueClaim } from '@/domain/enterprise/realized-value'
import {
  evaluateReviewCondition,
  transitionReviewSignal,
} from '@/domain/enterprise/review-condition'
import { evaluateCommercialPlan } from '@/domain/enterprise/product-unit-economics'
import type { ValueClaimRevision } from '@/domain/enterprise/realized-value'
const period = { start: '2026-01-01T00:00:00Z', end: '2026-02-01T00:00:00Z', timeZone: 'UTC' }
const basis = {
  organizationId: '00000000-0000-4000-8000-000000000001',
  dataMode: 'demo' as const,
  serviceId: '00000000-0000-4000-8000-000000000002',
  period,
  currency: 'KRW',
  recognitionBasis: 'period_cost' as const,
  scopeKey: 'api',
}
const claim = (id: string, amount = '10000000'): ValueClaimRevision => ({
  ...basis,
  id: `00000000-0000-4000-8000-0000000000${id === 'a' ? '11' : '12'}`,
  entityId: '00000000-0000-4000-8000-000000000003',
  revisionNo: 1,
  parentRevisionId: null,
  schemaVersion: 1,
  payloadHash: '0'.repeat(64),
  createdAt: '2026-02-02T00:00:00Z',
  createdBy: '00000000-0000-4000-8000-000000000004',
  kind: 'cash_saving',
  amount,
  effectKey: 'effect-1',
  duplicateResolution: 'unresolved',
  state: 'draft',
  evidenceRevisionIds: [],
  adjustments: [],
  syntheticDependency: true,
})
describe('관측 경제성 독립 산술', () => {
  it('V01 전체100과 부분20에서 전체절감80을 만들지 않는다', () => {
    expect(
      compareActualCost({ ...basis, amount: '100000000', complete: true, scopeKey: 'tca' }, [
        {
          ...basis,
          amount: '20000000',
          complete: true,
          economicEventId: '1',
          representation: 'invoiced_cost',
        },
      ]).status,
    ).toBe('unknown')
  })
  it('V02 API25와20의 제한 차이는 -5다', () => {
    expect(
      compareActualCost({ ...basis, amount: '25000000', complete: true }, [
        {
          ...basis,
          amount: '20000000',
          complete: true,
          economicEventId: '1',
          representation: 'invoiced_cost',
        },
      ]),
    ).toMatchObject({ status: 'calculated', delta: '-5000000', scopeKey: 'api', wholeTca: false })
  })
  it('V03 같은 사건의 표현을 더하지 않는다', () => {
    expect(
      compareActualCost(
        { ...basis, amount: '25', complete: true },
        ['invoiced_cost', 'usage_estimate'].map((representation) => ({
          ...basis,
          amount: '20',
          complete: true,
          economicEventId: '1',
          representation: representation as 'invoiced_cost' | 'usage_estimate',
        })),
      ).status,
    ).toBe('unknown')
  })
  it('부분기간과 UTC/현지월·통화·인식기준 혼합을 보류한다', () => {
    for (const change of [
      { complete: false },
      { currency: 'USD' },
      { recognitionBasis: 'cash' as const },
      { period: { ...period, timeZone: 'Asia/Seoul' } },
    ])
      expect(
        compareActualCost({ ...basis, amount: '25', complete: true }, [
          {
            ...basis,
            amount: '20',
            complete: true,
            economicEventId: '1',
            representation: 'invoiced_cost',
            ...change,
          },
        ]).status,
      ).toBe('unknown')
  })
  it('V04 요인20-12+5.4와 잔차1.6은15다', () => {
    expect(
      decomposeVariance('15', [
        { key: 'volume', amount: '20', valid: true },
        { key: 'price', amount: '-12', valid: true },
        { key: 'mix', amount: '5.4', valid: true },
      ]),
    ).toMatchObject({ knownContribution: '13.4', residual: '1.6' })
  })
  it('V05 유효하지 않은 중간 반사실은 미산정이다', () => {
    expect(decomposeVariance('15', [{ key: 'price', amount: '5', valid: false }])).toMatchObject({
      knownContribution: '0',
      residual: '15',
      unknownFactors: ['price'],
    })
  })
  it('EE-DATA-07 160000/154800분 차이는5200분으로 보존한다', () => {
    expect(laborTimeChange('160000', '154800', 'person_minute', '12000')).toMatchObject({
      saved: '5200',
      estimatedValue: '1040000',
      cashSaving: null,
    })
  })
  it('V07 동일 검수 add-back으로8-5+2=5를 계산한다', () => {
    const c = {
      ...claim('a', '8000000'),
      effectKey: '1',
      duplicateResolution: 'representative' as const,
      adjustments: [{ lineId: 'review', economicEventId: 'review', amount: '2000000' }],
    }
    expect(
      reconcileValueClaims([c], {
        ...basis,
        amount: '5000000',
        complete: true,
        lines: [{ ...basis, lineId: 'review', economicEventId: 'review', amount: '2000000' }],
      }),
    ).toMatchObject({
      status: 'calculated',
      netBenefit: '5000000',
      addBack: '2000000',
      basis: 'assumed',
    })
  })
  it('V08 다른 기간·원장 초과·누적 초과 add-back을 거부한다', () => {
    const c = {
      ...claim('a', '8'),
      duplicateResolution: 'representative' as const,
      adjustments: [{ lineId: 'review', economicEventId: 'review', amount: '3' }],
    }
    expect(() =>
      reconcileValueClaims([c], {
        ...basis,
        amount: '5',
        complete: true,
        lines: [{ ...basis, lineId: 'review', economicEventId: 'review', amount: '2' }],
      }),
    ).toThrow()
  })
  it('V08 다른 원장 사건·기간과 여러 주장의 누적 add-back을 거부한다', () => {
    const c = {
      ...claim('a', '8'),
      duplicateResolution: 'representative' as const,
      adjustments: [{ lineId: 'review', economicEventId: 'review', amount: '1.5' }],
    }
    const cost = {
      ...basis,
      amount: '5',
      complete: true,
      lines: [{ ...basis, lineId: 'review', economicEventId: 'review', amount: '2' }],
    }
    expect(() =>
      reconcileValueClaims([c], {
        ...cost,
        lines: [{ ...cost.lines[0]!, economicEventId: 'different' }],
      }),
    ).toThrow()
    expect(() =>
      reconcileValueClaims([c], {
        ...cost,
        lines: [{ ...cost.lines[0]!, period: { ...period, end: '2026-02-02T00:00:00Z' } }],
      }),
    ).toThrow()
    expect(() =>
      reconcileValueClaims([c, { ...c, id: claim('b').id, effectKey: 'effect-2' }], cost),
    ).toThrow()
  })
  it('V09 대응 미확인은 합산 보류, 대표 확인은10이다', () => {
    const a = claim('a'),
      b = claim('b')
    expect(
      reconcileValueClaims([a, b], { ...basis, amount: '0', complete: true, lines: [] }).status,
    ).toBe('unknown')
    expect(
      reconcileValueClaims(
        [
          { ...a, duplicateResolution: 'representative' },
          { ...b, duplicateResolution: 'excluded' },
        ],
        { ...basis, amount: '0', complete: true, lines: [] },
      ),
    ).toMatchObject({ grossBenefit: '10000000' })
  })
  it('V10 다른 경제적 의미를 합산하지 않는다', () => {
    expect(
      reconcileValueClaims(
        [
          { ...claim('a'), effectKey: 'a', duplicateResolution: 'representative' },
          { ...claim('b'), effectKey: 'b', kind: 'revenue', duplicateResolution: 'representative' },
        ],
        { ...basis, amount: '0', complete: true, lines: [] },
      ).status,
    ).toBe('unknown')
  })
  it('V12 0 이하 투자분모에는 비율이 없다', () => {
    expect(roiOf('10', '0')).toMatchObject({ status: 'not_applicable' })
    expect(roiOf('10', '-1')).toMatchObject({ status: 'not_applicable' })
  })
  it('V13 예산승인·합성자료로 finance_confirmed를 만들지 않는다', () => {
    expect(() => reviewValueClaim(claim('a'), 'finance_confirmed', [])).toThrow()
    expect(reviewValueClaim(claim('a'), 'rejected', []).state).toBe('rejected')
  })
  it('EE-MODEL-13 자료부족은 미충족과 다르다', () => {
    expect(
      evaluateReviewCondition(
        { kind: 'metric', metric: 'cost', period, operator: 'gt', threshold: '10', unit: 'KRW' },
        { now: '2026-02-02T00:00:00Z', metric: null },
      ),
    ).toBe('undetermined')
    const condition = {
      kind: 'metric' as const,
      metric: 'cost',
      period,
      operator: 'gt' as const,
      threshold: '10',
      unit: 'KRW',
    }
    const metric = { metric: 'cost', period, value: '11', unit: 'KRW' }
    expect(evaluateReviewCondition(condition, { now: '2026-02-02T00:00:00Z', metric })).toBe(
      'matched',
    )
    expect(
      evaluateReviewCondition(condition, {
        now: '2026-02-02T00:00:00Z',
        metric: { ...metric, metric: 'revenue' },
      }),
    ).toBe('undetermined')
    expect(
      evaluateReviewCondition(condition, {
        now: '2026-02-02T00:00:00Z',
        metric: { ...metric, period: { ...period, timeZone: 'Asia/Seoul' } },
      }),
    ).toBe('undetermined')
  })
  it('기한·임계값·근거 조건과 신호 전이를 판정한다', () => {
    expect(
      evaluateReviewCondition(
        { kind: 'deadline', dueAt: '2026-02-01T00:00:00Z' },
        { now: '2026-02-02T00:00:00Z' },
      ),
    ).toBe('matched')
    expect(() => transitionReviewSignal('resolved', 'acknowledged')).toThrow()
    expect(transitionReviewSignal('open', 'deferred')).toBe('deferred')
  })
  it('EE-CALC-19 30000건600원/900만원은300원·1800만원·900만원이다', () => {
    expect(
      evaluateCommercialPlan({
        period,
        unit: 'effective_completion',
        currency: 'KRW',
        demand: '30000',
        price: '600',
        priceBasis: 'user_assumption',
        qualityRate: '1',
        includedUnits: '0',
        overagePolicy: 'charge',
        unitLimit: null,
        baseFee: '0',
        discount: '0',
        refund: '0',
        supportCost: null,
        cost: { amount: '9000000', complete: true, supportIncluded: true },
        incrementalCost: null,
      }),
    ).toMatchObject({
      status: 'calculated',
      unitCost: '300',
      expectedRevenue: '18000000',
      scopeMargin: '9000000',
      observedRevenue: null,
      supportStatus: 'unknown',
      conclusion: 'assumed_scope_margin',
    })
  })
  it('불명 수요·경쟁가격과 지원비 중복을 막는다', () => {
    const plan = {
      period,
      unit: 'credit' as const,
      currency: 'KRW',
      demand: null,
      price: '600',
      priceBasis: 'public_competitor' as const,
      qualityRate: null,
      includedUnits: '0',
      overagePolicy: 'charge' as const,
      unitLimit: null,
      baseFee: '0',
      discount: '0',
      refund: '0',
      supportCost: null,
      cost: { amount: '9000000', complete: true, supportIncluded: true },
      incrementalCost: null,
    }
    expect(evaluateCommercialPlan(plan).status).toBe('unknown')
  })
})
