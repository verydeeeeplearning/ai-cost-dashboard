import { describe, expect, it } from 'vitest'
import {
  billingJoinedScope,
  compareBillingRecords,
  billingCorrectionSignalFields,
  explainBillingVariance,
  type BillingScopePlan,
  type BillingScopeRecord,
  type BillingOutcomeScope,
  type BillingScopeValue,
} from '@/domain/enterprise/billing-scope-comparison'
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const plan: BillingScopePlan = {
  organizationId: id(1),
  dataMode: 'demo',
  serviceId: id(2),
  period: { start: '2026-09-01T00:00:00.000Z', end: '2026-10-01T00:00:00.000Z', timeZone: 'UTC' },
  currency: 'USD',
  recognitionBasis: 'period_cost',
  scopeKey: 'api',
  boundaryRevisionId: id(3),
  definitionRevisionId: id(4),
  components: ['charge', 'tax', 'credit', 'refund'],
  amount: '25',
  complete: true,
}
const row = (change: Partial<BillingScopeRecord> = {}): BillingScopeRecord => ({
  recordId: id(5),
  importId: id(6),
  sourceHash: 'a'.repeat(64),
  parserVersion: 'billing-csv/1',
  original: {
    recordKind: 'cost',
    periodStart: '2026-09-01',
    periodEnd: '2026-10-01',
    costKind: 'invoiced_cost',
    component: 'charge',
    amount: '20',
    currency: 'USD',
    quantity: '',
    unit: '',
  },
  mapping: { ...plan, mappingRevisionId: id(7), economicEventId: 'event-1' },
  ...change,
})
const outcome: BillingOutcomeScope = { ...plan, complete: true }
const value: BillingScopeValue = {
  ...plan,
  revisionId: id(9),
  state: 'draft',
  syntheticDependency: true,
}
describe('EE-DATA-06의 원열/결합 및 V11/V14 계약 반례', () => {
  it.each([
    ['업무', { serviceId: id(20) }],
    ['경계', { boundaryRevisionId: id(21) }],
    ['정의', { definitionRevisionId: id(22) }],
    ['모드', { dataMode: 'customer' }],
    ['완전성', { complete: false }],
    ['현지 기간', { period: { ...plan.period, timeZone: 'Asia/Seoul' } }],
    ['기간 종료', { period: { ...plan.period, end: '2026-09-30T00:00:00.000Z' } }],
  ] as readonly (readonly [string, Partial<BillingOutcomeScope>])[])(
    '다른 성과 %s는 청구/가치와 결합하지 않는다',
    (_label, change) => {
      expect(billingJoinedScope(plan, { ...outcome, ...change }, [value])).toEqual({
        status: 'unknown',
        reasonCode: 'COMPARISON_SCOPE_MISMATCH',
      })
    },
  )
  it.each([
    ['업무', { serviceId: id(20) }],
    ['경계', { boundaryRevisionId: id(21) }],
    ['정의', { definitionRevisionId: id(22) }],
    ['통화', { currency: 'KRW' }],
    ['인식', { recognitionBasis: 'cash' }],
    ['구성', { components: ['charge'] }],
    ['기간', { period: { ...plan.period, start: '2026-09-02T00:00:00.000Z' } }],
  ] as readonly (readonly [string, Partial<BillingScopeValue>])[])(
    '다른 가치 %s는 청구/성과와 결합하지 않는다',
    (_label, change) => {
      expect(billingJoinedScope(plan, outcome, [{ ...value, ...change }])).toMatchObject({
        status: 'unknown',
        reasonCode: 'COMPARISON_SCOPE_MISMATCH',
      })
    },
  )
  it('일치한 draft는 범위만 일치하며 재무 확인으로 승격하지 않는다', () => {
    expect(billingJoinedScope(plan, outcome, [value])).toEqual({ status: 'matched' })
    expect(value.state).toBe('draft')
  })
  it('편익 없음과 반려한 가치에서는 미산정 상태를 유지한다', () => {
    expect(billingJoinedScope(plan, outcome, [])).toMatchObject({ reasonCode: 'VALUE_MISSING' })
    expect(billingJoinedScope(plan, outcome, [{ ...value, state: 'rejected' }])).toMatchObject({
      reasonCode: 'VALUE_MISSING',
    })
  })
  it('같은 행과 같은 사건/구성 요소의 중복 표현을 거부한다', () => {
    expect(compareBillingRecords(plan, [row(), row()], 'invoiced_cost', true)).toMatchObject({
      reasonCode: 'DUPLICATE_EVENT_REPRESENTATION',
    })
    expect(
      compareBillingRecords(plan, [row(), row({ recordId: id(10) })], 'invoiced_cost', true),
    ).toMatchObject({ reasonCode: 'DUPLICATE_EVENT_REPRESENTATION' })
  })
  it('같은 사건의 charge와 credit은 원래 음수 부호를 유지한다', () => {
    const credit = row({
      recordId: id(10),
      original: { ...row().original, component: 'credit', amount: '-2.50' },
    })
    expect(compareBillingRecords(plan, [row(), credit], 'invoiced_cost', true)).toMatchObject({
      actual: '17.5',
      delta: '-7.5',
    })
    expect(credit.original.amount).toBe('-2.50')
  })
  it('양수 credit과 잘못된 원열 enum은 기존 billing 규칙으로 거부한다', () => {
    expect(() =>
      compareBillingRecords(
        plan,
        [row({ original: { ...row().original, component: 'credit', amount: '2' } })],
        'invoiced_cost',
        true,
      ),
    ).toThrow()
    expect(() =>
      compareBillingRecords(
        plan,
        [row({ original: { ...row().original, costKind: 'paid' } })],
        'invoiced_cost',
        true,
      ),
    ).toThrow()
  })
  it('통화/인식/범위가 다른 자료와 미완전 자료의 차이를 만들지 않는다', () => {
    expect(
      compareBillingRecords({ ...plan, complete: false }, [row()], 'invoiced_cost', true).status,
    ).toBe('unknown')
    expect(compareBillingRecords(plan, [], 'invoiced_cost', true).status).toBe('unknown')
    expect(
      compareBillingRecords(
        plan,
        [row({ original: { ...row().original, costKind: 'usage_estimate' } })],
        'invoiced_cost',
        true,
      ),
    ).toMatchObject({ reasonCode: 'MIXED_COST_REPRESENTATIONS' })
  })
  it('원래 월 행이 비교 기간을 넘어가면 임의 일할하지 않는다', () => {
    expect(
      compareBillingRecords(
        { ...plan, period: { ...plan.period, start: '2026-09-02T00:00:00.000Z' } },
        [row()],
        'invoiced_cost',
        true,
      ),
    ).toMatchObject({ reasonCode: 'BILLING_PERIOD_NOT_CONTAINED' })
  })
  it('usage는 비용으로 환산하지 않고 선택하지 않은 tax도 합산하지 않는다', () => {
    expect(
      compareBillingRecords(
        plan,
        [
          row({
            original: {
              ...row().original,
              recordKind: 'usage',
              costKind: '',
              component: '',
              amount: '',
              currency: '',
              quantity: '12',
              unit: 'token',
            },
          }),
        ],
        'invoiced_cost',
        true,
      ),
    ).toMatchObject({ reasonCode: 'INCOMPLETE_SCOPE' })
    expect(
      compareBillingRecords(
        { ...plan, components: ['charge'] },
        [
          row(),
          row({ recordId: id(10), original: { ...row().original, component: 'tax', amount: '2' } }),
        ],
        'invoiced_cost',
        true,
      ),
    ).toMatchObject({ actual: '20' })
  })
  it('중복 구성 정책은 입력 오류이고 검증되지 않은 기준 재현은 기여로 만들지 않는다', () => {
    expect(() =>
      compareBillingRecords(
        { ...plan, components: ['charge', 'charge'] },
        [row()],
        'invoiced_cost',
        true,
      ),
    ).toThrow()
    expect(
      explainBillingVariance(plan, '20', {
        reproduced: null,
        steps: [{ factor: 'demand', result: plan }],
      }),
    ).toMatchObject({
      baselineReproduced: false,
      baselineAdjustment: null,
      knownContribution: '0',
      residual: '-5',
      unknownFactors: ['demand'],
    })
  })
  it('정정 신호는 결정적 원인 키로 새 open 입력만 만들고 과거 평가 참조를 보존한다', () => {
    const condition = {
      ...plan,
      id: id(30),
      entityId: id(31),
      revisionNo: 1,
      parentRevisionId: null,
      schemaVersion: 1 as const,
      payloadHash: 'b'.repeat(64),
      createdBy: id(1),
      createdAt: plan.period.end,
      targetRevisionId: id(32),
      condition: { kind: 'evidence_event' as const, event: 'corrected' as const },
    }
    const signal = billingCorrectionSignalFields(condition, id(40), id(41), true)
    expect(signal).toMatchObject({
      recordKind: 'review_signal',
      state: 'open',
      targetRevisionId: id(32),
      newEvaluationRunId: null,
    })
    expect(billingCorrectionSignalFields(condition, id(40), id(41), true)).toEqual(signal)
    expect(billingCorrectionSignalFields(condition, id(40), id(40), true)).toBeNull()
    expect(() =>
      billingCorrectionSignalFields(
        { ...condition, condition: { kind: 'manual' } },
        id(40),
        id(41),
        true,
      ),
    ).toThrow()
  })
})
