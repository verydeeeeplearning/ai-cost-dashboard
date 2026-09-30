import { describe, expect, it } from 'vitest'
import {
  actualGrainOf,
  actualRecordIssues,
  type ActualRecordFields,
} from '@/domain/platform/billing/actual-record'

function cost(overrides: Partial<ActualRecordFields> = {}): ActualRecordFields {
  return {
    recordKind: 'cost',
    periodStart: '2026-09-01',
    periodEnd: '2026-09-02',
    costKind: 'reported_cost',
    component: 'charge',
    amount: '12.50',
    currency: 'USD',
    quantity: '',
    unit: '',
    ...overrides,
  }
}

function usage(overrides: Partial<ActualRecordFields> = {}): ActualRecordFields {
  return cost({
    recordKind: 'usage',
    costKind: '',
    component: '',
    amount: '',
    currency: '',
    quantity: '1200000',
    unit: 'input_tokens',
    ...overrides,
  })
}

const codes = (fields: ActualRecordFields) =>
  actualRecordIssues(fields).map(({ field, code }) => `${field}:${code}`)

describe('실적 레코드의 규칙(2C 7-1, Test 7.1)', () => {
  it('일별·월별 비용과 사용량 행은 문제가 없다', () => {
    // Act and Assert
    expect(codes(cost())).toEqual([])
    expect(codes(cost({ periodStart: '2026-09-01', periodEnd: '2026-10-01' }))).toEqual([])
    expect(codes(usage())).toEqual([])
  })

  it('집계 단위는 [시작, 종료)가 하루이면 day, 달의 첫날부터 다음 달 첫날까지이면 month이고, 나머지는 지원하지 않는다', () => {
    // Act and Assert
    expect(actualGrainOf('2026-09-30', '2026-10-01')).toBe('day')
    expect(actualGrainOf('2026-02-01', '2026-03-01')).toBe('month')
    expect(actualGrainOf('2026-12-01', '2027-01-01')).toBe('month')
    expect(actualGrainOf('2026-09-01', '2026-09-08')).toBeNull()
    expect(actualGrainOf('2026-09-02', '2026-10-02')).toBeNull()
    expect(codes(cost({ periodStart: '2026-09-01', periodEnd: '2026-09-08' }))).toEqual([
      'period_end:PERIOD_GRAIN_UNSUPPORTED',
    ])
  })

  it('형식이 틀린 날짜와 시작일이 종료일 이후인 기간은 PERIOD_INVALID다', () => {
    // Act and Assert
    expect(codes(cost({ periodStart: '2026-02-30' }))).toEqual(['period_start:PERIOD_INVALID'])
    expect(codes(cost({ periodEnd: '2026/09/02' }))).toEqual(['period_end:PERIOD_INVALID'])
    expect(codes(cost({ periodStart: '2026-09-02', periodEnd: '2026-09-01' }))).toEqual([
      'period_end:PERIOD_INVALID',
    ])
  })

  it('비용 행은 비용 종류·구성 요소·금액·통화가 필요하고, 비어 있는 금액을 0으로 바꾸지 않는다', () => {
    // Act and Assert
    expect(codes(cost({ recordKind: 'spend' }))).toEqual(['record_kind:RECORD_KIND_INVALID'])
    expect(codes(cost({ costKind: 'net' }))).toEqual(['cost_kind:COST_KIND_INVALID'])
    expect(codes(cost({ component: 'discount' }))).toEqual(['component:COMPONENT_INVALID'])
    expect(codes(cost({ amount: '' }))).toEqual(['amount:AMOUNT_REQUIRED'])
    expect(codes(cost({ amount: '1,200' }))).toEqual(['amount:AMOUNT_INVALID'])
    expect(codes(cost({ currency: 'usd' }))).toEqual(['currency:CURRENCY_INVALID'])
  })

  it('음수 금액은 크레딧·환불에만 허용하고, 크레딧·환불의 양수 금액은 부호 규칙 위반이다', () => {
    // Act and Assert
    expect(codes(cost({ component: 'credit', amount: '-5' }))).toEqual([])
    expect(codes(cost({ component: 'refund', amount: '-0.25' }))).toEqual([])
    expect(codes(cost({ component: 'credit', amount: '5' }))).toEqual(['amount:CREDIT_SIGN'])
    expect(codes(cost({ component: 'charge', amount: '-1' }))).toEqual(['amount:NEGATIVE_AMOUNT'])
    expect(codes(cost({ component: 'tax', amount: '-1' }))).toEqual(['amount:NEGATIVE_AMOUNT'])
  })

  it('사용량 행은 0 이상의 수량과 단위가 필요하고, 금액·통화·비용 종류를 함께 적으면 비용과 사용량의 혼합이다', () => {
    // Act and Assert
    expect(codes(usage({ quantity: '' }))).toEqual(['quantity:QUANTITY_REQUIRED'])
    expect(codes(usage({ quantity: '-3' }))).toEqual(['quantity:QUANTITY_INVALID'])
    expect(codes(usage({ quantity: 'many' }))).toEqual(['quantity:QUANTITY_INVALID'])
    expect(codes(usage({ unit: ' ' }))).toEqual(['unit:UNIT_REQUIRED'])
    expect(codes(usage({ amount: '3', currency: 'USD' }))).toEqual(['amount:COST_FIELDS_IN_USAGE'])
    expect(codes(usage({ costKind: 'reported_cost' }))).toEqual(['cost_kind:COST_FIELDS_IN_USAGE'])
  })
})
