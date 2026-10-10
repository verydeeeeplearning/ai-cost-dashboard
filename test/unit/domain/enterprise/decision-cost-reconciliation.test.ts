import { describe, expect, it } from 'vitest'
import {
  reconcileDecisionCosts,
  type DecisionCostReconciliationRow,
} from '@/domain/enterprise/decision-cost-reconciliation'

const period = {
  start: '2026-09-01T00:00:00.000Z',
  end: '2026-10-01T00:00:00.000Z',
  timeZone: 'UTC',
}
const row = (
  id: string,
  estimated: boolean,
  start: string,
  end: string,
  amount: string,
): DecisionCostReconciliationRow => ({
  id,
  organizationId: '11111111-1111-4111-8111-111111111111',
  dataMode: 'demo',
  sourceId: 'synthetic',
  serviceKey: 'support',
  economicEventKey: 'event',
  period,
  currency: 'KRW',
  recognitionBasis: 'period_cost',
  chargeType: 'usage',
  estimated,
  amount,
  sourceHash: 'a'.repeat(64),
  sourceRevision: '1',
  coverage: {
    policy: 'uniform_quantity/1',
    populationKey: 'requests',
    unit: 'request',
    start,
    end,
    moneyMinorUnit: '1',
  },
})

describe('고정 usage 모집단의 동일성', () => {
  it('usage 필드 순서와 같은 최소 단위의 표기 차이는 의미를 바꾸지 않는다', () => {
    const plan = row('plan', true, '0', '100', '100'),
      actual = row('actual', false, '0', '60', '60')
    const usage = {
      sourceId: 'usage',
      sourceRecordKey: 'requests',
      sourceRevision: '1',
      payloadHash: 'a'.repeat(64),
    }
    const reversed = {
      payloadHash: usage.payloadHash,
      sourceRevision: usage.sourceRevision,
      sourceRecordKey: usage.sourceRecordKey,
      sourceId: usage.sourceId,
    }
    expect(
      reconcileDecisionCosts([
        { ...plan, coverage: { ...plan.coverage!, usage } },
        { ...actual, coverage: { ...actual.coverage!, moneyMinorUnit: '1.0', usage: reversed } },
      ]).groups[0],
    ).toMatchObject({ ambiguous: false, knownAmount: '100' })
  })
  it('같은 좌표라도 서로 다른 고정 usage 개정은 대사하지 않는다', () => {
    const plan = row('plan', true, '0', '100', '100'),
      actual = row('actual', false, '0', '60', '60')
    const usage = {
      sourceId: 'usage',
      sourceRecordKey: 'requests',
      sourceRevision: '1',
      payloadHash: 'a'.repeat(64),
    }
    const result = reconcileDecisionCosts([
      { ...plan, coverage: { ...plan.coverage!, usage } },
      {
        ...actual,
        coverage: {
          ...actual.coverage!,
          usage: { ...usage, sourceRevision: '2', payloadHash: 'b'.repeat(64) },
        },
      },
    ])
    expect(result.groups[0]).toMatchObject({
      ambiguous: true,
      knownAmount: null,
      reasons: ['COVERAGE_BASIS_MISMATCH'],
    })
  })
})
describe('계획 비용과 확정 청구의 명시적 수량 대사', () => {
  it('100건 추정 중60건만 확정으로 대체하고40건을 유지한다', () => {
    const result = reconcileDecisionCosts([
      row('plan', true, '0', '100', '100'),
      row('actual', false, '0', '60', '72'),
    ])
    expect(result.groups[0]).toMatchObject({
      knownAmount: '112',
      replacedEstimateAmount: '60',
      remainingEstimateAmount: '40',
      confirmedAmount: '72',
      ambiguous: false,
    })
    expect(result.groups[0]!.ranges.map((r) => [r.start, r.end, r.status])).toEqual([
      ['0', '60', 'covered'],
      ['60', '100', 'uncovered'],
    ])
  })
  it('겹친 두 청구의 공통 구간은 모호함으로 남긴다', () => {
    const result = reconcileDecisionCosts([
      row('plan', true, '0', '100', '100'),
      row('a', false, '0', '60', '60'),
      row('b', false, '40', '100', '60'),
    ])
    expect(result.groups[0]).toMatchObject({ ambiguous: true, knownAmount: null })
    expect(result.groups[0]!.ranges.map((r) => r.status)).toEqual([
      'covered',
      'ambiguous',
      'covered',
    ])
  })
  it('범위 없는 동일 금액은 자동 대사하지 않는다', () => {
    const result = reconcileDecisionCosts([
      { ...row('plan', true, '0', '100', '100'), coverage: null },
      { ...row('a', false, '0', '100', '100'), coverage: null },
    ])
    expect(result.groups[0]).toMatchObject({
      knownAmount: null,
      ambiguous: true,
      reasons: ['MISSING_EXPLICIT_COVERAGE'],
      remainingEstimateAmount: null,
      replacedEstimateAmount: null,
      confirmedAmount: null,
    })
  })
  it('credit과 환불은 수량을 덮지 않고 음수 금액을 유지한다', () => {
    const credit = {
      ...row('credit', false, '0', '60', '-5'),
      chargeType: 'credit' as const,
      coverage: null,
    }
    const refund = { ...credit, id: 'refund', chargeType: 'refund' as const, amount: '-7' }
    expect(
      reconcileDecisionCosts([
        row('plan', true, '0', '100', '100'),
        row('a', false, '0', '60', '60'),
        credit,
        refund,
      ]).groups[0],
    ).toMatchObject({ knownAmount: '88', remainingEstimateAmount: '40', adjustmentAmount: '-12' })
  })
  it('기간·통화·경제 사건·인식 기준을 서로 합치지 않는다', () => {
    const base = row('plan', true, '0', '100', '100')
    const actual = row('a', false, '0', '60', '60')
    expect(
      reconcileDecisionCosts([
        base,
        { ...actual, currency: 'USD' },
        { ...actual, id: 'b', economicEventKey: 'other' },
        { ...actual, id: 'c', recognitionBasis: 'cash' },
      ]).groups,
    ).toHaveLength(4)
  })
  it('배부 최소 단위의 반올림 후에도 원천금액을 보존한다', () => {
    const result = reconcileDecisionCosts([
      row('plan', true, '0', '3', '10'),
      row('a', false, '0', '1', '4'),
    ]).groups[0]!
    expect(Number(result.remainingEstimateAmount) + Number(result.replacedEstimateAmount)).toBe(10)
  })
  it('한도·중복 원천·잘못된 범위·양수 환불을 거부한다', () => {
    const a = row('a', true, '0', '100', '100')
    expect(() => reconcileDecisionCosts([a, a])).toThrow()
    expect(() =>
      reconcileDecisionCosts([{ ...a, coverage: { ...a.coverage!, end: '0' } }]),
    ).toThrow()
    expect(() =>
      reconcileDecisionCosts([{ ...a, chargeType: 'refund', estimated: false }]),
    ).toThrow()
    expect(() =>
      reconcileDecisionCosts(Array.from({ length: 257 }, (_, i) => ({ ...a, id: String(i) }))),
    ).toThrow()
  })
  it('맞닿는 청구와 계획 모집단 밖 청구는 겹친 것으로 취급하지 않는다', () => {
    const result = reconcileDecisionCosts([
      row('plan', true, '0', '100', '100'),
      row('a', false, '0', '60', '60'),
      row('b', false, '60', '100', '40'),
      row('c', false, '100', '120', '20'),
    ]).groups[0]!
    expect(result).toMatchObject({
      knownAmount: '120',
      remainingEstimateAmount: '0',
      replacedEstimateAmount: '100',
      confirmedAmount: '120',
      ambiguous: false,
    })
  })
})
