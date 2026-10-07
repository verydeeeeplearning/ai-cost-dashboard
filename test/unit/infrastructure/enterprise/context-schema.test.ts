import { describe, expect, it } from 'vitest'
import {
  enterpriseContextSchema,
  enterpriseCostValueSchema,
  enterpriseMoneySchema,
  enterprisePeriodSchema,
  enterpriseProvenanceSchema,
  enterpriseQuantitySchema,
  enterpriseRevisionSchema,
} from '@/infrastructure/persistence/enterprise-context-schema'

const organizationId = '00000000-0000-4000-8000-000000000001'
const period = {
  start: '2026-10-01T00:00:00Z',
  end: '2027-01-01T00:00:00Z',
  timeZone: 'Asia/Seoul',
}
const reference = {
  scope: 'organization' as const,
  organizationId,
  dataMode: 'customer' as const,
  dataType: 'organization_invoice' as const,
  revisionId: '00000000-0000-4000-8000-000000000002',
  applicabilityRevisionId: '00000000-0000-4000-8000-000000000003',
}
const context = { scope: { organizationId, dataMode: 'customer' }, period, references: [reference] }

describe('전사 공통 입력의 엄격한 경계', () => {
  it('같은 조직·자료 모드의 고정 참조와 명시적 기간을 복원한다', () => {
    expect(enterpriseContextSchema.parse(context)).toEqual(context)
  })

  it.each([
    { ...context, confirmedBy: organizationId },
    { ...context, scope: { ...context.scope, roles: ['admin'] } },
    { ...context, references: [{ ...reference, organizationId: reference.revisionId }] },
    { ...context, references: [{ ...reference, dataMode: 'demo' }] },
    { ...context, references: [{ ...reference, rawSql: 'select 1' }] },
  ])('추가 필드와 다른 조직·자료 모드의 내부 참조를 거부한다: %#', (input) => {
    expect(enterpriseContextSchema.safeParse(input).success).toBe(false)
  })

  it('공개 고정 참조를 허용하되 latest와 내부 자료 필드 혼합은 거부한다', () => {
    const publicRef = {
      scope: 'public',
      dataType: 'official_price',
      revisionId: 'prices-2026-10',
      applicabilityRevisionId: 'applicability-1',
    }
    expect(enterpriseContextSchema.safeParse({ ...context, references: [publicRef] }).success).toBe(
      true,
    )
    for (const invalid of [
      { ...publicRef, revisionId: 'latest' },
      { ...publicRef, organizationId },
      { ...publicRef, revisionId: ' ' },
    ])
      expect(enterpriseContextSchema.safeParse({ ...context, references: [invalid] }).success).toBe(
        false,
      )
  })

  it.each([
    { ...period, start: '2026-02-30T00:00:00Z' },
    { ...period, end: period.start },
    { ...period, start: '2026-10-01' },
    { ...period, timeZone: 'Not/AZone' },
    { ...period, endInclusive: true },
  ])('기간의 자동 날짜 보정과 숨은 포함 정책을 거부한다: %#', (input) => {
    expect(enterprisePeriodSchema.safeParse(input).success).toBe(false)
  })

  it('공수의 분 단위를 유지하고 알 수 없는 단위·음수·과도한 숫자를 거부한다', () => {
    const quantity = {
      value: '154800',
      unit: 'person_minute',
      period,
      populationId: 'inquiries-2026-10',
    }
    expect(enterpriseQuantitySchema.parse(quantity)).toEqual(quantity)
    for (const invalid of [
      { ...quantity, unit: 'credits' },
      { ...quantity, value: '-1' },
      { ...quantity, value: '1'.repeat(41) },
      { ...quantity, value: '1e3' },
      { ...quantity, populationId: '' },
    ])
      expect(enterpriseQuantitySchema.safeParse(invalid).success).toBe(false)
  })

  it('통화와 인식 기준을 강제하고 금액을 표시 반올림하지 않는다', () => {
    const money = { amount: '0.000000000001', currency: 'KRW', recognitionBasis: 'cash' }
    expect(enterpriseMoneySchema.parse(money)).toEqual(money)
    for (const invalid of [
      { ...money, currency: '' },
      { amount: '10', currency: 'KRW' },
      { ...money, amount: '1.0000000000001' },
    ]) {
      expect(enterpriseMoneySchema.safeParse(invalid).success).toBe(false)
    }
  })

  it('합성 의존을 false로 바꾸는 입력과 추가 원천 필드를 거부한다', () => {
    expect(
      enterpriseProvenanceSchema.parse({
        sourceKind: 'synthetic_fixture',
        syntheticDependency: true,
      }),
    ).toEqual({ sourceKind: 'synthetic_fixture', syntheticDependency: true })
    expect(
      enterpriseProvenanceSchema.safeParse({
        sourceKind: 'synthetic_fixture',
        syntheticDependency: false,
      }).success,
    ).toBe(false)
    expect(
      enterpriseProvenanceSchema.safeParse({
        sourceKind: 'telemetry',
        syntheticDependency: false,
        financeConfirmed: true,
      }).success,
    ).toBe(false)
  })

  it('불변 개정의 영속 ID·부모·번호·해시를 검증한다', () => {
    const revision = {
      id: reference.revisionId,
      entityId: organizationId,
      revisionNo: 1,
      parentRevisionId: null,
      schemaVersion: 1,
      payloadHash: 'a'.repeat(64),
      createdAt: period.start,
      createdBy: reference.applicabilityRevisionId,
    }
    expect(enterpriseRevisionSchema.parse(revision)).toEqual(revision)
    for (const invalid of [
      { ...revision, id: organizationId },
      { ...revision, revisionNo: 2 },
      { ...revision, payloadHash: 'old-hash' },
      { ...revision, approved: true },
    ]) {
      expect(enterpriseRevisionSchema.safeParse(invalid).success).toBe(false)
    }
  })

  it('부분 비용·실제 0·적용 불가를 그대로 유지한다', () => {
    const partial = {
      status: 'unknown',
      reasonCode: 'LABOR_RATE_MISSING',
      missingFields: ['labor.rate'],
      knownPartial: { amount: '5000000', currency: 'KRW' },
    }
    expect(enterpriseCostValueSchema.parse(partial)).toEqual(partial)
    expect(
      enterpriseCostValueSchema.parse({
        status: 'calculated',
        value: { amount: '0', currency: 'KRW' },
      }).status,
    ).toBe('calculated')
    expect(
      enterpriseCostValueSchema.parse({ status: 'not_applicable', reasonCode: 'NO_OUTCOME' })
        .status,
    ).toBe('not_applicable')
    expect(
      enterpriseCostValueSchema.safeParse({
        ...partial,
        value: { amount: '5000000', currency: 'KRW' },
      }).success,
    ).toBe(false)
    expect(enterpriseCostValueSchema.safeParse({ status: 'calculated', value: null }).success).toBe(
      false,
    )
  })
})
