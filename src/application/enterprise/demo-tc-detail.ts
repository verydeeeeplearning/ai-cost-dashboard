import type { BenchmarkRepository } from '@/application/ports/benchmark-repository'
import { evaluateCostLedger } from '@/domain/tca/cost-ledger'
import { TCA_CATEGORIES, type CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import type { CostLineRevision } from '@/domain/tca/cost-line'
import {
  calculatedCost,
  notApplicableCost,
  unknownCost,
  type CostValue,
} from '@/domain/value-objects/cost-value'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import type { EnterpriseCostValueDto } from './dtos/context'
import type { DemoTcFields, DemoTcPreview, DemoTechnicalEvidence } from './dtos/demo-tc-detail'
export const DEFAULT_TC_FIELDS: DemoTcFields = {
  basis: 'period_cost',
  labor: '',
  training: '',
  requests: '30000',
  jointPercent: '90',
  retryPercent: '10',
}
const uid = (n: number) => `66666666-6666-4666-8666-${String(n).padStart(12, '0')}`
const period = { start: '2026-10-01T00:00:00Z', end: '2026-11-01T00:00:00Z', timeZone: 'UTC' }
const meta = (n: number) => ({
  organizationId: uid(1),
  dataMode: 'demo' as const,
  id: uid(n),
  entityId: uid(n + 1000),
  revisionNo: 1,
  parentRevisionId: null,
  schemaVersion: 1,
  payloadHash: 'a'.repeat(64),
  createdAt: '2026-10-07T00:00:00Z',
  createdBy: uid(2),
})
const dto = (cost: CostValue): EnterpriseCostValueDto =>
  cost.status === 'calculated'
    ? { status: 'calculated', value: { amount: cost.value.amount.toString(), currency: 'KRW' } }
    : cost.status === 'unknown'
      ? {
          status: 'unknown',
          reasonCode: cost.reasonCode,
          missingFields: cost.missingFields,
          ...(cost.knownPartial
            ? { knownPartial: { amount: cost.knownPartial.amount.toString(), currency: 'KRW' } }
            : {}),
        }
      : { status: 'not_applicable', reasonCode: cost.reasonCode }
const decimal = (v: string) => {
  if (typeof v !== 'string' || !/^\d{1,12}(\.\d{1,6})?$/.test(v))
    throw new Error('0 이상의 유효한 숫자를 입력해 주세요.')
  return Decimal.parse(v)
}
export function previewDemoTcCost(fields: DemoTcFields): DemoTcPreview {
  if (!['period_cost', 'nominal_cash'].includes(fields.basis))
    throw new Error('비용 기준을 확인해 주세요.')
  const requests = decimal(fields.requests),
    joint = decimal(fields.jointPercent),
    retry = decimal(fields.retryPercent)
  if (
    !requests.isInteger() ||
    joint.compare(Decimal.fromInteger(100)) > 0 ||
    retry.compare(Decimal.fromInteger(100)) > 0
  )
    throw new Error('요청은 정수, 동시 통과율과 재시도율은 0~100%로 입력해 주세요.')
  const values = [
    ['api', '모델 API', 'model_api', 'compute', '12000000'],
    ['seats', 'AI 좌석', 'ai_seats', 'software', '4000000'],
    ['gpu', 'GPU 임대', 'compute', 'compute', '20000000'],
    ['storage', '저장', 'data_search', 'software', '3000000'],
    ['network', '네트워크', 'data_search', 'compute', '1000000'],
    ['platform', '플랫폼', 'platform', 'software', '2000000'],
    ['labor', '인력 (사용자 가정)', 'personnel', 'personnel', fields.labor],
    ['security', '보안', 'security_controls', 'software', '1000000'],
    ['development', '일회성 개발', 'model_development', 'personnel', '24000000'],
    [
      'training',
      '교육·전환 (월 원가 가정)',
      'change_management',
      'personnel',
      fields.training === ''
        ? ''
        : decimal(fields.training).times(Decimal.fromInteger(12)).toString(),
    ],
  ] as const
  const lines: CostLineRevision[] = values.map(
    ([key, , categoryId, legacyComponent, value], i) => ({
      ...meta(20 + i),
      boundaryRevisionId: uid(3),
      economicEventId: uid(200 + i),
      sourceLineKey: key,
      categoryId,
      legacyComponent,
      tags: [],
      origin: 'manual_assumption',
      provenance: { sourceKind: 'synthetic_fixture', syntheticDependency: true },
      evidenceLevel: 'assumed',
      chargeType: 'charge',
      originalAmount:
        value === ''
          ? unknownCost('ASSUMPTION_UNCONFIRMED', [key])
          : calculatedCost(Money.of(decimal(value), 'KRW')),
      fx: null,
      quantity: null,
      rate: null,
      rateUnitQuantity: null,
      servicePeriod: i >= 8 ? { ...period, end: '2027-10-01T00:00:00Z' } : period,
      cashDate: period.start,
      recognitionPolicy: i >= 8 ? 'equal_months' : 'as_reported',
      recurrence: i >= 8 ? 'one_time' : 'recurring',
      inclusion: 'separate',
      includedInLineId: null,
      scope: { kind: 'unallocated' },
      ownerRole: '합성 검토 담당',
      taxRecoverable: null,
      evidence: [],
      assumptions: ['TC 별도 합성 원장 · 고객 청구 아님'],
    }),
  )
  lines.push({
    ...lines[2]!,
    ...meta(40),
    sourceLineKey: 'facility-included',
    categoryId: 'facility_energy',
    legacyComponent: 'facility',
    inclusion: 'included_in_other',
    includedInLineId: lines[2]!.entityId,
    originalAmount: notApplicableCost('BUNDLED_IN_GPU_PRICE'),
  })
  const boundary: CostBoundaryRevision = {
    ...meta(3),
    target: { type: 'service', serviceId: uid(5), serviceRevisionId: uid(6) },
    period,
    reportingCurrency: 'KRW',
    recognitionBasis: fields.basis,
    taxonomyVersion: 'tca-taxonomy/1',
    taxPolicy: 'reported',
    fxPolicyRevisionId: null,
    allocationPolicyRevisionId: null,
    categoryScope: TCA_CATEGORIES.map((categoryId) => ({
      categoryId,
      status: categoryId === 'maintenance_support' ? 'not_applicable' : 'included',
      reason:
        categoryId === 'maintenance_support' ? '합성 원장의 임대 범위 밖 별도 유지비 없음' : null,
      ownerRole: '합성 검토 담당',
    })),
    expectedInputs: lines.map((line) => ({
      key: line.sourceLineKey,
      categoryId: line.categoryId,
      required: true,
    })),
  }
  const evaluated = evaluateCostLedger(boundary, {
    ...meta(4),
    boundaryRevisionId: boundary.id,
    lines,
  })
  const unique = requests.times(joint).dividedBy(Decimal.fromInteger(100)),
    calls = requests.times(Decimal.ONE.plus(retry.dividedBy(Decimal.fromInteger(100))))
  const unit = unique.isZero()
    ? unknownCost('ZERO_OUTCOME_DENOMINATOR', ['jointResults'])
    : evaluated.total.status === 'calculated'
      ? calculatedCost(evaluated.total.value.dividedBy(unique))
      : unknownCost('TOTAL_COST_UNCONFIRMED', evaluated.completeness.missingFields)
  return {
    fixtureId: 'DEMO-TC-DETAIL-r1',
    fields: { ...fields },
    total: dto(evaluated.total),
    unitCost: dto(unit),
    uniqueResults: unique.toString(),
    calls: calls.toString(),
    missing: evaluated.completeness.missingFields,
    rows: evaluated.rows.map((row, i) => ({
      key: row.sourceLineKey,
      name: values[i]?.[1] ?? '시설·전력 (GPU 단가 포함)',
      cost: dto(row.cost),
      included: row.includedInTotal,
      recognition: i >= 8 && i < 10 ? '12개월 균등 인식' : '보고 범위 전액 인식',
    })),
  }
}
/** 고정된 공개 자료를 읽는다. 합성 공급 후보와 고객 결과에 자동 적용하지 않는다. */
export async function readDemoTechnicalEvidence(
  repository: BenchmarkRepository,
): Promise<DemoTechnicalEvidence> {
  const s = await repository.getSnapshot('inferencex-2026-09-29')
  return {
    snapshotId: s.snapshotId,
    contentHash: s.contentHash,
    sourceName: s.source.name,
    retrievedAt: s.source.retrievedAt,
    sourceUrl: s.source.requests[0]?.url ?? s.source.apiBaseUrl,
    curves: s.curves.map((c) => ({
      id: c.id,
      model: s.models.find((m) => m.key === c.key.model)?.displayName ?? c.key.model,
      hardware: s.hardware.find((h) => h.id === c.key.hardwareId)?.name ?? c.key.hardwareId,
      framework: c.key.framework,
      precision: c.key.precision,
      date: c.key.date,
      inputLength: c.key.isl,
      outputLength: c.key.osl,
      benchmarkType: c.key.benchmarkType,
      specDecoding: c.key.specDecoding,
      disaggregated: c.key.disaggregated,
      image: c.image ?? null,
      points: c.points.map((p) => ({
        response: p.interactivity.toString(),
        throughput: p.throughput.toString(),
        concurrency: p.concurrency,
        runUrl: p.runUrl ?? c.runUrl ?? null,
      })),
    })),
  }
}
