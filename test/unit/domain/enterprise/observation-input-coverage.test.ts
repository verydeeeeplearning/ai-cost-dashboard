import { describe, expect, it } from 'vitest'
import { summarizeOutcomeMeasurements } from '@/domain/enterprise/measurement'
import {
  assertCommercialPlanFields,
  type CommercialPlanFields,
} from '@/domain/enterprise/service-commercial-plan'
import {
  assertRevenueDataset,
  type RevenueDatasetRevision,
  type RevenueRow,
} from '@/domain/enterprise/revenue-dataset'
import {
  assertEnterpriseMeasurement,
  type QualityMeasurement,
} from '@/domain/enterprise/measurement-record'
import { EnterpriseMeasurementParser } from '@/infrastructure/enterprise/measurement-parser'
import {
  measurementDataset,
  measurementDefinition,
  outcomeRow,
} from '../../../support/enterprise-measurements'

const period = measurementDefinition.period
const plan: CommercialPlanFields = {
  period,
  unit: 'effective_completion',
  currency: 'KRW',
  demand: '100',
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
  cost: { amount: '30000', complete: true, supportIncluded: true },
  incrementalCost: null,
}
const sale: RevenueRow = {
  transactionKey: 'synthetic-sale',
  transactionAt: '2026-10-20T00:00:00.000Z',
  servicePeriod: period,
  currency: 'KRW',
  gross: '60000',
  discount: '5000',
  refund: '10000',
  recognized: '45000',
  recognitionPolicy: 'service_period',
  unit: 'effective_completion',
  quantity: '100',
}
function revenue(records: readonly RevenueRow[] = [sale]): RevenueDatasetRevision {
  const d = measurementDataset([])
  return {
    organizationId: d.organizationId,
    dataMode: 'customer',
    id: d.id,
    entityId: d.entityId,
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: 'a'.repeat(64),
    createdAt: d.createdAt,
    createdBy: d.createdBy,
    serviceId: d.serviceId,
    definitionRevisionId: d.definitionRevisionId,
    segmentRevisionId: d.mappingRevisionId,
    sourceImportId: d.sourceImportId,
    sourceHash: d.sourceHash,
    mappingRevisionId: d.mappingRevisionId,
    period,
    records,
    completeness: 'complete',
    missingScope: null,
    datumBasis: 'assumed',
    syntheticDependency: true,
  }
}
const quality: QualityMeasurement = {
  kind: 'quality',
  evaluationStage: 'joint_quality_slo',
  sourceRecordKey: 'quality-1',
  serviceId: measurementDefinition.serviceId,
  definitionRevisionId: measurementDefinition.id,
  populationId: measurementDefinition.populationId!,
  period,
  occurredAt: '2026-10-31T00:00:00.000Z',
  populationCount: '10',
  eligibleCount: '10',
  missingCount: '0',
  qualityPassedCount: '8',
  sloPassedCount: '8',
  jointPassedCount: '8',
  jointBasis: 'direct_joint',
  sampleMethod: 'full_population',
}
describe('E06 정규화 입력의 금액·공동 판정 계약: 합성 자료', () => {
  it.each([
    {
      name: '마지막 요금 구간 미개방',
      change: { priceTiers: [{ upTo: '100', price: '1' }] },
      field: 'priceTiers',
    },
    {
      name: '청구 결과 대응 0',
      change: { outcomeUnitsPerBillingUnit: '0' },
      field: 'outcomeUnitsPerBillingUnit',
    },
    { name: '음수 예상 수요', change: { demand: '-1' }, field: 'demand' },
    {
      name: '음수 원가',
      change: { cost: { amount: '-1', complete: true, supportIncluded: true } },
      field: 'cost',
    },
    { name: '음수 품질 비율', change: { qualityRate: '-0.1' }, field: 'qualityRate' },
    { name: '100% 초과 품질 비율', change: { qualityRate: '1.1' }, field: 'qualityRate' },
    { name: '원통화 미지정', change: { currency: '원' }, field: 'currency' },
  ])('$name 상품 입력은 해당 필드를 지적한다', ({ change, field }) => {
    expect(() => assertCommercialPlanFields({ ...plan, ...change })).toThrow(
      expect.objectContaining({ code: 'INVALID_INPUT', field }),
    )
  })
  it.each([
    { name: '거래 키 공백', row: { transactionKey: ' ' }, field: 'transactionKey' },
    { name: '통화 미정규화', row: { currency: 'krw' }, field: 'transactionKey' },
    { name: '음수 원매출', row: { gross: '-1' }, field: 'gross' },
    { name: '할인 환불 합계 초과', row: { discount: '50000', refund: '20000' }, field: 'refund' },
    { name: '순금액 초과 인식', row: { recognized: '45001' }, field: 'recognized' },
  ])('$name 매출은 인식 합계에 들어가지 않는다', ({ row, field }) => {
    expect(() => assertRevenueDataset(revenue([{ ...sale, ...row }]))).toThrow(
      expect.objectContaining({ code: 'INVALID_INPUT', field }),
    )
  })
  it('같은 거래 중복·부분 범위 누락·원문 hash 누락은 확정 매출 계약에서 차단한다', () => {
    expect(() => assertRevenueDataset(revenue([sale, sale]))).toThrow(
      expect.objectContaining({ field: 'transactionKey' }),
    )
    expect(() =>
      assertRevenueDataset({ ...revenue(), completeness: 'partial', missingScope: ' ' }),
    ).toThrow(expect.objectContaining({ field: 'missingScope' }))
    expect(() => assertRevenueDataset({ ...revenue(), sourceHash: '' })).toThrow(
      expect.objectContaining({ field: 'sourceHash' }),
    )
  })
  it.each([
    { name: '합성 의존', mode: 'customer' as const, synthetic: true },
    { name: 'demo 자료', mode: 'demo' as const, synthetic: false },
  ])('$name 매출은 observed로 바꿀 수 없다', ({ mode, synthetic }) => {
    expect(() =>
      assertRevenueDataset({
        ...revenue(),
        dataMode: mode,
        syntheticDependency: synthetic,
        datumBasis: 'observed',
      }),
    ).toThrow(expect.objectContaining({ field: 'datumBasis' }))
  })
  it('행이 없는 원천의 모집단 미확인은 완료 0과 구분한다', () => {
    expect(summarizeOutcomeMeasurements(measurementDataset([]), measurementDefinition)).toEqual({
      status: 'unknown',
      reasonCode: 'EMPTY_SOURCE_UNKNOWN',
    })
  })
  it.each([
    { accepted: null, result: { status: 'unknown', reasonCode: 'MEASUREMENT_UNKNOWN' } },
    { accepted: false, result: { status: 'calculated', value: '0' } },
    { accepted: true, result: { status: 'calculated', value: '1' } },
  ])('초안 채택 $accepted 은 완료 판정과 독립적이다', ({ accepted, result }) => {
    const definition = { ...measurementDefinition, outcomeKind: 'draft_acceptance' as const }
    const row = outcomeRow({ evaluationStage: 'draft_acceptance', acceptedDraft: accepted })
    expect(summarizeOutcomeMeasurements(measurementDataset([row]), definition)).toMatchObject(
      result,
    )
  })
  it('완료 정의는 품질 공동 점수를 대신 곱하지 않고 완료 상태만 세며 늦게 도착한 이전 시도를 합산하지 않는다', () => {
    const definition = { ...measurementDefinition, outcomeKind: 'completion' as const }
    const rows = [
      outcomeRow({
        evaluationStage: 'completion',
        sourceRecordKey: 'late-2',
        attemptNo: 2,
        qualityPassed: null,
        sloPassed: null,
      }),
      outcomeRow({ evaluationStage: 'completion', sourceRecordKey: 'old-1', status: 'rejected' }),
    ]
    expect(summarizeOutcomeMeasurements(measurementDataset(rows), definition)).toMatchObject({
      status: 'calculated',
      value: '1',
    })
  })
  it('관측으로 표시한 assumed_joint 집계는 직접 공동 판정으로 승격하지 않는다', () => {
    const dataset = {
      ...measurementDataset([]),
      measurementKind: 'quality' as const,
      records: [{ ...quality, jointBasis: 'assumed_joint' as const }],
    }
    expect(summarizeOutcomeMeasurements(dataset, measurementDefinition)).toEqual({
      status: 'unknown',
      reasonCode: 'JOINT_NOT_OBSERVED',
    })
  })
  it('완료 정의의 quality 집계는 완료 원문 행을 대신하지 못한다', () => {
    const dataset = {
      ...measurementDataset([]),
      measurementKind: 'quality' as const,
      records: [{ ...quality, evaluationStage: 'completion' as const }],
    }
    expect(
      summarizeOutcomeMeasurements(dataset, {
        ...measurementDefinition,
        outcomeKind: 'completion',
      }),
    ).toEqual({ status: 'unknown', reasonCode: 'AGGREGATE_SCOPE_UNKNOWN' })
  })
  it.each([
    { name: '소수 모집단', changes: { populationCount: '1.5' } },
    { name: '음수 모집단', changes: { populationCount: '-1' } },
    { name: '시작 전 행', changes: { occurredAt: '2026-09-30T23:59:59.999Z' } },
    { name: '모집단 초과 eligible', changes: { eligibleCount: '11' } },
    { name: 'eligible 초과 누락', changes: { missingCount: '11' } },
    { name: '확인 범위 초과 통과', changes: { qualityPassedCount: '11' } },
    { name: '불가능 공동 교집합', changes: { jointPassedCount: '5' } },
  ])('$name 정규화 원문은 거부되며 공동 성과를 만들지 않는다', ({ changes }) => {
    const row = { ...quality, ...changes }
    expect(() => assertEnterpriseMeasurement(row)).toThrow(
      expect.objectContaining({ code: 'INVALID_INPUT' }),
    )
    const parser = new EnterpriseMeasurementParser()
    expect(() =>
      parser.parse(
        new TextEncoder().encode(JSON.stringify([row])),
        'quality',
        'enterprise-measurement-json/1',
      ),
    ).toThrow(expect.objectContaining({ code: 'INVALID_IMPORT' }))
  })
})
