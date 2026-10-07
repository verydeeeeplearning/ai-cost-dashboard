import { describe, expect, it } from 'vitest'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import {
  recognizeContractPrepayment,
  reconcileContractConsumption,
} from '@/domain/enterprise/contract-consumption'

const scope = {
  organizationId: '00000000-0000-4000-8000-000000000001',
  dataMode: 'customer' as const,
}
const revision = {
  entityId: '00000000-0000-4000-8000-000000000002',
  revisionId: '00000000-0000-4000-8000-000000000003',
}
const evidence = [
  {
    scope: 'public' as const,
    dataType: 'synthetic_fixture' as const,
    revisionId: 'fixture-v1',
    applicabilityRevisionId: 'case-v1',
  },
]
const period = { start: '2026-01-01T00:00:00Z', end: '2027-01-01T00:00:00Z', timeZone: 'UTC' }
describe('약정 사용과 선납 원가의 분리', () => {
  it('2400만 선납의 월 원가200만·3개월후미사용1800만·향후지급0·환급불가를 구분한다', () => {
    const result = recognizeContractPrepayment({
      ...scope,
      contractRevision: revision,
      confidence: 'hypothesis',
      evidence,
      servicePeriod: period,
      prepaid: Money.of(Decimal.parse('24000000'), 'KRW'),
      serviceMonths: 12,
      elapsedMonths: 3,
      futurePayments: [],
      asOf: '2026-04-01T00:00:00Z',
      refund: { kind: 'non_refundable' },
    })
    expect(result.monthlyRecognition.map((value) => value.amount.toString())).toEqual(
      Array(12).fill('2000000'),
    )
    expect(result.recognized.amount.toString()).toBe('6000000')
    expect(result.unused.amount.toString()).toBe('18000000')
    expect(result.futurePayments.amount.toString()).toBe('0')
    expect(result.refundable.status).toBe('calculated')
    if (result.refundable.status === 'calculated')
      expect(result.refundable.value.amount.toString()).toBe('0')
  })
  it('기초+추가-소비-만료=기말을 확인하고 같은 사용 배치나 다른 단위는 거부한다', () => {
    const base = {
      ...scope,
      contractRevision: revision,
      period,
      unit: 'gpu_hour',
      sku: 'sku-a',
      region: 'seoul',
      opening: '100',
      closing: '50',
      expiresAt: null,
    }
    const events = [
      {
        ...scope,
        id: 'add',
        kind: 'addition' as const,
        at: period.start,
        value: '20',
        unit: 'gpu_hour',
        sku: 'sku-a',
        region: 'seoul',
        contractRevision: revision,
        evidence,
      },
      {
        ...scope,
        id: 'consume',
        kind: 'consumption' as const,
        at: '2026-02-01T00:00:00Z',
        value: '70',
        unit: 'gpu_hour',
        sku: 'sku-a',
        region: 'seoul',
        contractRevision: revision,
        evidence,
      },
    ]
    expect(reconcileContractConsumption({ ...base, events }).closing.toString()).toBe('50')
    expect(() =>
      reconcileContractConsumption({ ...base, events: [...events, events[1]!] }),
    ).toThrow()
    expect(() =>
      reconcileContractConsumption({
        ...base,
        events: events.map((row) => ({ ...row, unit: 'token' })),
      }),
    ).toThrow()
  })
  it('선납 인식시각이 서비스기간보다 앞서거나 다른계약의 향후지급이면 거부한다', () => {
    const base = {
      ...scope,
      contractRevision: revision,
      confidence: 'hypothesis' as const,
      evidence,
      servicePeriod: period,
      prepaid: Money.of(Decimal.parse('24000000'), 'KRW'),
      serviceMonths: 12,
      elapsedMonths: 3,
      futurePayments: [],
      asOf: '2026-04-01T00:00:00Z',
      refund: { kind: 'non_refundable' as const },
    }
    expect(() => recognizeContractPrepayment({ ...base, asOf: '2025-12-31T00:00:00Z' })).toThrow()
    expect(() =>
      recognizeContractPrepayment({
        ...base,
        futurePayments: [
          {
            ...scope,
            id: 'foreign-contract',
            at: '2026-05-01T00:00:00Z',
            amount: Money.of(Decimal.parse('-1'), 'KRW'),
            kind: 'payment',
            paymentStatus: 'due',
            confidence: 'hypothesis',
            evidence,
            originRevision: { ...revision, revisionId: '00000000-0000-4000-8000-000000000005' },
          },
        ],
      }),
    ).toThrow()
  })
  it('원가누계를 한번 반올림하고 월별차액을 배정해 반복소수선납도 총액을 보존한다', () => {
    const result = recognizeContractPrepayment({
      ...scope,
      contractRevision: revision,
      confidence: 'hypothesis',
      evidence,
      servicePeriod: period,
      prepaid: Money.of(Decimal.ONE, 'KRW'),
      serviceMonths: 3,
      elapsedMonths: 2,
      futurePayments: [],
      asOf: '2026-03-01T00:00:00Z',
      refund: { kind: 'unknown' },
    })
    expect(result.monthlyRecognition.map((value) => value.amount.toString())).toEqual([
      '0.333333333333',
      '0.333333333334',
      '0.333333333333',
    ])
    expect(result.recognized.amount.toString()).toBe('0.666666666667')
    expect(result.recognized.plus(result.unused).amount.toString()).toBe('1')
    expect(
      result.monthlyRecognition
        .reduce((total, value) => total.plus(value), Money.zero('KRW'))
        .amount.toString(),
    ).toBe('1')
    expect(result.refundable).toMatchObject({
      status: 'unknown',
      reasonCode: 'REFUND_TERMS_UNCONFIRMED',
    })
  })
  it('만료사건을 기말에서 차감하고 만료분 재사용·잔액초과·기말불일치는 거부한다', () => {
    const event = {
      ...scope,
      id: 'expire',
      kind: 'expiration' as const,
      at: '2026-06-01T00:00:00Z',
      value: '100',
      unit: 'gpu_hour',
      sku: 'sku-a',
      region: 'seoul',
      contractRevision: revision,
      evidence,
    }
    const base = {
      ...scope,
      contractRevision: revision,
      period,
      unit: 'gpu_hour',
      sku: 'sku-a',
      region: 'seoul',
      opening: '100',
      closing: '0',
      expiresAt: event.at,
      events: [event],
    }
    expect(reconcileContractConsumption(base).expired.toString()).toBe('100')
    expect(() =>
      reconcileContractConsumption({
        ...base,
        events: [
          { ...event, id: 'use', kind: 'consumption', at: '2026-07-01T00:00:00Z', value: '1' },
        ],
      }),
    ).toThrow()
    expect(() =>
      reconcileContractConsumption({ ...base, events: [{ ...event, value: '101' }] }),
    ).toThrow()
    expect(() => reconcileContractConsumption({ ...base, closing: '1' })).toThrow()
    expect(() =>
      reconcileContractConsumption({ ...base, events: [{ ...event, region: 'other' }] }),
    ).toThrow()
    expect(() =>
      reconcileContractConsumption({ ...base, events: [{ ...event, dataMode: 'demo' }] }),
    ).toThrow()
  })
})
