import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createObservationCoverageFixture } from '../../../support/enterprise-observations-coverage'
import {
  coverageDefinition,
  coverageHttp,
  coveragePassed,
  coveragePlanFields,
  coverageRevenue,
  coverageRevenuePreview,
  coverageRevenueRow,
  coverageRevise,
  coverageSegment,
  coverageService,
  observationStoredState,
  observations,
  type CoverageFixture,
} from '../../../support/enterprise-observations-coverage-actions'
import type { CommercialPlanFields } from '@/domain/enterprise/service-commercial-plan'

let f: CoverageFixture
beforeEach(async () => {
  f = await createObservationCoverageFixture()
})
afterEach(async () => {
  await f?.close()
})
async function plan(changes: Partial<CommercialPlanFields> = {}) {
  const segment = await coverageSegment(f)
  const view = await coverageRevise(f, {
    recordKind: 'commercial_plan',
    serviceId: f.service.entityId,
    segmentRevisionId: segment.revision.id,
    definitionRevisionId: f.definition.id,
    fields: coveragePlanFields(f, changes),
    syntheticDependency: true,
  })
  return { segment, view }
}

describe('E06 상품·매출 누락 branch의 production 저장 계약', () => {
  it.each(['definition', 'segment'] as const)(
    '없는 %s 고정 참조는 거부하고 상태를 보존한다',
    async (kind) => {
      const segment = await coverageSegment(f)
      const before = await observationStoredState(f)
      await expect(
        coverageRevise(f, {
          recordKind: 'commercial_plan',
          serviceId: f.service.entityId,
          definitionRevisionId: kind === 'definition' ? randomUUID() : f.definition.id,
          segmentRevisionId: kind === 'segment' ? randomUUID() : segment.revision.id,
          fields: coveragePlanFields(f),
          syntheticDependency: true,
        }),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' })
      expect(await observationStoredState(f)).toEqual(before)
    },
  )
  it.each(['definition', 'segment'] as const)(
    '다른 서비스의 %s를 상품에 연결하지 않는다',
    async (kind) => {
      const other = await coverageService(f)
      const segment = await coverageSegment(
        f,
        kind === 'segment' ? other.entityId : f.service.entityId,
      )
      const definition =
        kind === 'definition'
          ? await coverageDefinition(f, { serviceId: other.entityId })
          : f.definition
      const before = await observationStoredState(f)
      await expect(
        coverageRevise(f, {
          recordKind: 'commercial_plan',
          serviceId: f.service.entityId,
          definitionRevisionId: definition.id,
          segmentRevisionId: segment.revision.id,
          fields: coveragePlanFields(f),
          syntheticDependency: true,
        }),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' })
      expect(await observationStoredState(f)).toEqual(before)
    },
  )
  it.each([
    {
      name: '기간 시작',
      changes: { period: { start: '2026-10-02T00:00:00.000Z' } },
      code: 'COMPARISON_SCOPE_MISMATCH',
    },
    {
      name: '기간 종료',
      changes: { period: { end: '2026-10-31T00:00:00.000Z' } },
      code: 'COMPARISON_SCOPE_MISMATCH',
    },
    {
      name: '시간대',
      changes: { period: { timeZone: 'Asia/Seoul' } },
      code: 'COMPARISON_SCOPE_MISMATCH',
    },
  ])('$name 변경은 고정 결과 정의와 같아야 한다', async ({ changes, code }) => {
    const segment = await coverageSegment(f)
    const fields = coveragePlanFields(f, {
      ...changes,
      period: { ...f.definition.period, ...('period' in changes ? changes.period : {}) },
    })
    const before = await observationStoredState(f)
    await expect(
      coverageRevise(f, {
        recordKind: 'commercial_plan',
        serviceId: f.service.entityId,
        definitionRevisionId: f.definition.id,
        segmentRevisionId: segment.revision.id,
        fields,
        syntheticDependency: true,
      }),
    ).rejects.toMatchObject({ code })
    expect(await observationStoredState(f)).toEqual(before)
  })
  it('청구 단위 대응을 모르면 입력은 보존하고 유효완료 단가를 산정하지 않는다', async () => {
    const { segment, view } = await plan({ unit: 'credit' })
    const before = await observationStoredState(f)
    const response = await coverageHttp(f, f.routes.commercialPreview, undefined, {
      revisionId: view.revision.id,
    })
    const unknown = {
      status: 'unknown',
      reasonCode: 'UNIT_MAPPING_UNKNOWN',
      observedRevenue: null,
    }
    expect(coveragePassed<{ result: unknown }>(response, 200).result).toEqual(unknown)
    expect(await observationStoredState(f)).toEqual(before)

    const corrected = await coverageRevise(
      f,
      {
        recordKind: 'commercial_plan',
        serviceId: f.service.entityId,
        segmentRevisionId: segment.revision.id,
        definitionRevisionId: f.definition.id,
        fields: coveragePlanFields(f, { unit: 'credit', outcomeUnitsPerBillingUnit: '0.5' }),
        syntheticDependency: true,
      },
      view,
    )
    expect(corrected.revision.parentRevisionId).toBe(view.revision.id)
    const afterCorrection = await observationStoredState(f)
    const u = observations(f)
    expect(await u.commercialPreview(f.context, f.scope, corrected.revision.id)).toMatchObject({
      result: {
        status: 'calculated',
        effectiveCompletionUnits: '50',
        costPerEffectiveCompletion: '600',
      },
    })
    expect(await u.commercialPreview(f.context, f.scope, view.revision.id)).toMatchObject({
      result: unknown,
    })
    const stored = await u.read(f.context, {
      scope: f.scope,
      recordKind: 'commercial_plan',
      revisionId: view.revision.id,
    })
    expect(stored.revision).toEqual(view.revision)
    expect(await observationStoredState(f)).toEqual(afterCorrection)
  })
  it('명시 단위 대응이 있는 credit 상품은 저장하고 매출 없는 GET을 반복해도 쓰지 않는다', async () => {
    const { view } = await plan({ unit: 'credit', outcomeUnitsPerBillingUnit: '0.5' })
    const before = await observationStoredState(f)
    for (let i = 0; i < 2; i++) {
      const response = await coverageHttp(f, f.routes.commercialPreview, undefined, {
        revisionId: view.revision.id,
      })
      expect(coveragePassed(response, 200)).toMatchObject({
        revenue: { status: 'unknown', reasonCode: 'REVENUE_MISSING' },
        syntheticDependency: true,
      })
      expect(response.headers.get('cache-control')).toBe('private, no-store')
    }
    expect(await observationStoredState(f)).toEqual(before)
  })
  it('없는 상품·매출 개정은 GET에서 NOT_FOUND이며 기록을 추가하지 않는다', async () => {
    const { view } = await plan()
    const before = await observationStoredState(f)
    await expect(
      observations(f).commercialPreview(f.context, f.scope, randomUUID()),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(
      observations(f).commercialPreview(f.context, f.scope, view.revision.id, randomUUID()),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    expect(await observationStoredState(f)).toEqual(before)
  })
  it.each(['service', 'definition', 'segment'] as const)(
    '매출의 %s 범위가 상품과 다르면 실매출을 비교하지 않는다',
    async (kind) => {
      const { view, segment } = await plan()
      const otherService = kind === 'service' ? await coverageService(f) : f.service
      const definition =
        kind === 'definition' || kind === 'service'
          ? await coverageDefinition(f, { serviceId: otherService.entityId })
          : f.definition
      const otherSegment =
        kind === 'segment' || kind === 'service'
          ? await coverageSegment(f, otherService.entityId)
          : segment
      const revenue = await coverageRevenue(f, otherSegment, {
        serviceId: otherService.entityId,
        definitionRevisionId: definition.id,
      })
      const before = await observationStoredState(f)
      const result = await observations(f).commercialPreview(
        f.context,
        f.scope,
        view.revision.id,
        revenue.view.revision.id,
      )
      expect(result).toMatchObject({
        revenue: { status: 'unknown', reasonCode: 'REVENUE_DEFINITION_MISMATCH' },
      })
      expect(await observationStoredState(f)).toEqual(before)
    },
  )
  it.each([
    {
      name: '부분 매출',
      fields: { completeness: 'partial' as const, missingScope: '후반부 환불 미수입' },
      row: {},
      reason: 'REVENUE_PARTIAL',
    },
    { name: '통화', fields: {}, row: { currency: 'USD' }, reason: 'REVENUE_BASIS_MISMATCH' },
    {
      name: '청구 단위',
      fields: {},
      row: { unit: 'action' as const },
      reason: 'REVENUE_BASIS_MISMATCH',
    },
    {
      name: '인식 방식',
      fields: {},
      row: { recognitionPolicy: 'cash_received' as const },
      reason: 'REVENUE_BASIS_MISMATCH',
    },
    {
      name: '거래 서비스 기간 시작',
      fields: {},
      row: { servicePeriod: { start: '2026-10-02T00:00:00.000Z' } },
      reason: 'REVENUE_PERIOD_MISMATCH',
    },
    {
      name: '거래 서비스 기간 종료',
      fields: {},
      row: { servicePeriod: { end: '2026-10-31T00:00:00.000Z' } },
      reason: 'REVENUE_PERIOD_MISMATCH',
    },
    {
      name: '거래 서비스 시간대',
      fields: {},
      row: { servicePeriod: { timeZone: 'Asia/Seoul' } },
      reason: 'REVENUE_PERIOD_MISMATCH',
    },
    {
      name: 'dataset 기간 시작',
      fields: { period: { start: '2026-10-02T00:00:00.000Z' } },
      row: {},
      reason: 'REVENUE_PERIOD_MISMATCH',
    },
    {
      name: 'dataset 기간 종료',
      fields: { period: { end: '2026-10-31T00:00:00.000Z' } },
      row: {},
      reason: 'REVENUE_PERIOD_MISMATCH',
    },
    {
      name: 'dataset 시간대',
      fields: { period: { timeZone: 'Asia/Seoul' } },
      row: {},
      reason: 'REVENUE_PERIOD_MISMATCH',
    },
  ])(
    '$name 차이는 고정 데이터 보존 후 비교를 미확인으로 만든다',
    async ({ fields, row, reason }) => {
      const { view, segment } = await plan()
      const record = coverageRevenueRow(f, {
        ...row,
        servicePeriod: {
          ...f.definition.period,
          ...('servicePeriod' in row ? row.servicePeriod : {}),
        },
      })
      const revenue = await coverageRevenue(
        f,
        segment,
        {
          ...fields,
          period: { ...f.definition.period, ...('period' in fields ? fields.period : {}) },
        },
        [record],
      )
      const before = await observationStoredState(f)
      expect(
        await observations(f).commercialPreview(
          f.context,
          f.scope,
          view.revision.id,
          revenue.view.revision.id,
        ),
      ).toMatchObject({
        revenue: { status: 'unknown', reasonCode: reason },
        result: { observedRevenue: null },
      })
      expect(await observationStoredState(f)).toEqual(before)
    },
  )
  it.each([
    { at: '2026-09-30T23:59:59.999Z', expected: 'unknown' },
    { at: '2026-10-01T00:00:00.000Z', expected: 'calculated' },
    { at: '2026-11-01T00:00:00.000Z', expected: 'unknown' },
  ])('현금 수입 시각 $at 은 시작 포함·종료 제외 경계를 따른다', async ({ at, expected }) => {
    const { view, segment } = await plan()
    const revenue = await coverageRevenue(f, segment, {}, [
      coverageRevenueRow(f, { transactionAt: at, recognitionPolicy: 'cash_received' }),
    ])
    const before = await observationStoredState(f)
    const result = await observations(f).commercialPreview(
      f.context,
      f.scope,
      view.revision.id,
      revenue.view.revision.id,
      'cash_received',
    )
    expect(result.revenue.status).toBe(expected)
    if (expected === 'unknown')
      expect(result.revenue).toMatchObject({ reasonCode: 'REVENUE_PERIOD_MISMATCH' })
    else expect(result.revenue).toMatchObject({ revenue: '45000', basis: 'assumed' })
    expect(await observationStoredState(f)).toEqual(before)
  })
  it('동일 원문 preview 재시도는 import·원문·감사를 추가하지 않는다', async () => {
    const segment = await coverageSegment(f)
    const mappingRevisionId = randomUUID()
    const first = await coverageRevenuePreview(f, segment, { mappingRevisionId })
    const before = await observationStoredState(f)
    expect(await coverageRevenuePreview(f, segment, { mappingRevisionId })).toEqual(first)
    expect(await observationStoredState(f)).toEqual(before)
  })
  it('정정은 새 import를 확정하고 과거 매출과 raw bytes를 보존하며 stale 재시도를 rollback한다', async () => {
    const { view, segment } = await plan()
    const first = await coverageRevenue(f, segment)
    const source = await coverageRevenuePreview(f, segment, {}, [
      coverageRevenueRow(f, {
        transactionKey: 'corrected-sale',
        gross: '70000',
        recognized: '55000',
      }),
    ])
    const u = observations(f)
    const validated = await u.validateRevenue(f.context, f.scope, source.id, 0)
    if (!validated) throw new Error('매출 검증 저장 결과 누락')
    const input = {
      scope: f.scope,
      importId: source.id,
      expectedImportGeneration: 1,
      validationHash: validated.validationHash!,
      datasetId: first.view.revision.entityId,
      expectedRevisionId: first.view.revision.id,
      expectedGeneration: first.view.generation,
    }
    const corrected = await u.confirmRevenue(f.context, input)
    expect(corrected.revision).toMatchObject({
      parentRevisionId: first.view.revision.id,
      revisionNo: 2,
    })
    const before = await observationStoredState(f)
    expect(
      await u.read(f.context, {
        scope: f.scope,
        recordKind: 'revenue_dataset',
        revisionId: first.view.revision.id,
      }),
    ).toEqual(first.view)
    expect(
      await u.commercialPreview(f.context, f.scope, view.revision.id, corrected.revision.id),
    ).toMatchObject({ revenue: { status: 'calculated', revenue: '55000', basis: 'assumed' } })
    await expect(u.confirmRevenue(f.context, input)).rejects.toMatchObject({
      code: 'REVISION_CONFLICT',
    })
    expect(await observationStoredState(f)).toEqual(before)
    const audit = await f.database.client.query<{ action: string }>(
      "select action from audit_events where action='enterprise.measurement.replaced'",
    )
    expect(audit.rows).toHaveLength(1)
  })
  it('정정 datasetId 누락과 import 반려 후 중복 검증·반려는 저장을 바꾸지 않는다', async () => {
    const segment = await coverageSegment(f)
    const source = await coverageRevenuePreview(f, segment)
    const u = observations(f)
    const validated = await u.validateRevenue(f.context, f.scope, source.id, 0)
    if (!validated) throw new Error('매출 검증 저장 결과 누락')
    const before = await observationStoredState(f)
    await expect(
      u.confirmRevenue(f.context, {
        scope: f.scope,
        importId: source.id,
        expectedImportGeneration: 1,
        validationHash: validated.validationHash!,
        expectedRevisionId: randomUUID(),
        expectedGeneration: 1,
      }),
    ).rejects.toMatchObject({ code: 'MALFORMED_REQUEST' })
    expect(await observationStoredState(f)).toEqual(before)
    await u.rejectRevenue(f.context, f.scope, source.id, 1)
    const rejected = await observationStoredState(f)
    await expect(u.rejectRevenue(f.context, f.scope, source.id, 1)).rejects.toMatchObject({
      code: 'REVISION_CONFLICT',
    })
    await expect(u.validateRevenue(f.context, f.scope, source.id, 2)).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    })
    expect(await observationStoredState(f)).toEqual(rejected)
  })
  it('고객 invoice 입력 계약의 observed 분류는 할인·환불 후 인식액만 GET에 노출한다: 합성 자료', async () => {
    await f.close()
    f = await createObservationCoverageFixture({
      dataMode: 'customer',
      sourceKind: 'organization_invoice',
    })
    const { view, segment } = await plan()
    const revenue = await coverageRevenue(f, segment, {
      datumBasis: 'observed',
      syntheticDependency: false,
    })
    const before = await observationStoredState(f)
    const response = await coverageHttp(
      f,
      f.routes.commercialPreview,
      undefined,
      { revisionId: view.revision.id },
      undefined,
      '&revenueRevisionId=' + revenue.view.revision.id,
    )
    expect(coveragePassed(response, 200)).toMatchObject({
      result: { observedRevenue: '45000' },
      revenue: {
        status: 'calculated',
        revenue: '45000',
        basis: 'observed',
        syntheticDependency: false,
      },
      syntheticDependency: true,
    })
    expect(await observationStoredState(f)).toEqual(before)
  }, 120_000)
})
