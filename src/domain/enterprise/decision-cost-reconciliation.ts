import { InvalidInputError } from '@/domain/errors/domain-error'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import {
  assertEnterprisePeriod,
  assertEnterpriseScope,
  parseEnterpriseDecimal,
  type EnterprisePeriod,
  type EnterpriseScope,
  type EnterpriseRecognitionBasis,
  ENTERPRISE_RECOGNITION_BASES,
} from './context'
import { assertEnterpriseText } from './business-service'
import { allocateResourceCost } from './resource-allocation'

export const DECISION_COST_RECONCILIATION_POLICY = 'decision-cost-reconciliation/1' as const
/** 원천이 명시한 동일 모집단의 수량 좌표입니다. 금액이나 전체 사용량에서 범위를 추측하지 않습니다. */
export interface DecisionCostCoverage {
  readonly policy: 'uniform_quantity/1'
  readonly populationKey: string
  readonly unit: 'request' | 'token' | 'gpu_hour'
  readonly start: string
  readonly end: string
  readonly moneyMinorUnit: string
  readonly usage?: {
    readonly sourceId: string
    readonly sourceRecordKey: string
    readonly sourceRevision: string
    readonly payloadHash: string
  }
}
export interface DecisionCostReconciliationRow extends EnterpriseScope {
  readonly id: string
  readonly sourceId: string
  readonly serviceKey: string
  readonly economicEventKey: string
  readonly sourceRevision: string
  readonly sourceHash: string
  readonly period: EnterprisePeriod
  readonly amount: string
  readonly currency: string
  readonly recognitionBasis: EnterpriseRecognitionBasis
  readonly chargeType: 'usage' | 'fixed' | 'credit' | 'refund'
  readonly estimated: boolean
  readonly coverage: DecisionCostCoverage | null
}
interface Range {
  readonly start: string
  readonly end: string
  readonly status: 'covered' | 'uncovered' | 'ambiguous'
  readonly estimated: readonly { id: string; amount: string }[]
  readonly confirmed: readonly { id: string; amount: string }[]
}
const sum = (values: readonly string[]) =>
  values.reduce((a, b) => a.plus(Decimal.parse(b)), Decimal.ZERO).toString()
const segmentId = (i: number) => `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`
function validate(row: DecisionCostReconciliationRow) {
  assertEnterpriseScope(row)
  assertEnterprisePeriod(row.period)
  for (const field of [
    'id',
    'sourceId',
    'serviceKey',
    'economicEventKey',
    'sourceRevision',
  ] as const)
    assertEnterpriseText(row[field], field, 512)
  if (
    !/^[a-f0-9]{64}$/.test(row.sourceHash) ||
    typeof row.estimated !== 'boolean' ||
    !ENTERPRISE_RECOGNITION_BASES.includes(row.recognitionBasis) ||
    !['usage', 'fixed', 'credit', 'refund'].includes(row.chargeType)
  )
    throw new InvalidInputError('row', '고정 원천과 명시적 비용 기준이 필요합니다.')
  Money.of(parseEnterpriseDecimal(row.amount), row.currency)
  if (
    (row.chargeType === 'credit' || row.chargeType === 'refund') &&
    parseEnterpriseDecimal(row.amount).isPositive()
  )
    throw new InvalidInputError('amount', 'credit과 환불 금액은0 이하여야 합니다.')
  if (row.coverage) {
    const c = row.coverage
    assertEnterpriseText(c.populationKey, 'populationKey', 512)
    if (c.usage) {
      for (const field of ['sourceId', 'sourceRecordKey', 'sourceRevision'] as const)
        assertEnterpriseText(c.usage[field], field, 512)
      if (!/^[a-f0-9]{64}$/.test(c.usage.payloadHash))
        throw new InvalidInputError('usage', '고정 사용량 hash가 필요합니다.')
    }
    if (
      c.policy !== 'uniform_quantity/1' ||
      !['request', 'token', 'gpu_hour'].includes(c.unit) ||
      parseEnterpriseDecimal(c.start).isNegative() ||
      parseEnterpriseDecimal(c.end).compare(parseEnterpriseDecimal(c.start)) <= 0 ||
      !parseEnterpriseDecimal(c.moneyMinorUnit).isPositive()
    )
      throw new InvalidInputError(
        'coverage',
        '균등 단가와 양의 수량 범위·최소 금액 단위가 필요합니다.',
      )
  }
}
/** 정정 사슬에서 선택한 현재 행만 받습니다. 과거 평가나 원천 행을 수정하지 않습니다. */
export function reconcileDecisionCosts(rows: readonly DecisionCostReconciliationRow[]) {
  if (rows.length > 256) throw new InvalidInputError('rows', '최대256개 고정 비용행을 대사합니다.')
  const buckets = new Map<string, DecisionCostReconciliationRow[]>(),
    ids = new Set<string>()
  for (const row of rows) {
    validate(row)
    if (ids.has(row.id))
      throw new InvalidInputError('id', '같은 고정 원천 행을 중복 대사할 수 없습니다.')
    ids.add(row.id)
    const key = JSON.stringify([
      row.organizationId.toLowerCase(),
      row.dataMode,
      row.sourceId,
      row.serviceKey,
      row.economicEventKey,
      new Date(row.period.start).toISOString(),
      new Date(row.period.end).toISOString(),
      row.period.timeZone,
      row.currency,
      row.recognitionBasis,
    ])
    buckets.set(key, [...(buckets.get(key) ?? []), row])
  }
  const groups = [...buckets]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, grouped]) => {
      grouped.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
      const adjustments = grouped.filter((r) => ['credit', 'refund'].includes(r.chargeType))
      const costs = grouped.filter((r) => !['credit', 'refund'].includes(r.chargeType))
      const reasons: string[] = []
      if (costs.some((r) => !r.coverage)) reasons.push('MISSING_EXPLICIT_COVERAGE')
      const coverageKeys = new Set(
        costs.map(
          (r) =>
            r.coverage &&
            JSON.stringify([
              r.coverage.populationKey,
              r.coverage.unit,
              r.coverage.policy,
              Decimal.parse(r.coverage.moneyMinorUnit).toString(),
              r.coverage.usage
                ? [
                    r.coverage.usage.sourceId,
                    r.coverage.usage.sourceRecordKey,
                    r.coverage.usage.sourceRevision,
                    r.coverage.usage.payloadHash,
                  ]
                : null,
            ]),
        ),
      )
      if (coverageKeys.size > 1) reasons.push('COVERAGE_BASIS_MISMATCH')
      if (adjustments.some((r) => r.estimated)) reasons.push('ESTIMATED_ADJUSTMENT_UNRESOLVED')
      const ranges: Range[] = []
      if (!reasons.length && costs.length) {
        const endpoints = [
          ...new Set(
            costs.flatMap((r) => [
              Decimal.parse(r.coverage!.start).toString(),
              Decimal.parse(r.coverage!.end).toString(),
            ]),
          ),
        ].sort((a, b) => Decimal.parse(a).compare(Decimal.parse(b)))
        const intervals = endpoints
          .slice(0, -1)
          .map((start, i) => ({ start, end: endpoints[i + 1]! }))
        const amounts = new Map<string, Map<string, string>>()
        for (const row of costs) {
          const c = row.coverage!
          const segments = intervals.flatMap((r, i) =>
            Decimal.parse(r.start).compare(Decimal.parse(c.start)) >= 0 &&
            Decimal.parse(r.end).compare(Decimal.parse(c.end)) <= 0
              ? [
                  {
                    id: segmentId(i),
                    weight: Decimal.parse(r.end).minus(Decimal.parse(r.start)).toString(),
                  },
                ]
              : [],
          )
          const allocation = allocateResourceCost(
            Money.of(Decimal.parse(row.amount), row.currency),
            segments,
            { kind: 'weighted', minorUnit: c.moneyMinorUnit },
          )
          amounts.set(
            row.id,
            new Map(allocation.allocations.map((a) => [a.id, a.amount.amount.toString()])),
          )
        }
        intervals.forEach((r, i) => {
          const selected = costs.filter((row) => amounts.get(row.id)!.has(segmentId(i)))
          if (!selected.length) return
          const estimated = selected
            .filter((row) => row.estimated)
            .map((row) => ({ id: row.id, amount: amounts.get(row.id)!.get(segmentId(i))! }))
          const confirmed = selected
            .filter((row) => !row.estimated)
            .map((row) => ({ id: row.id, amount: amounts.get(row.id)!.get(segmentId(i))! }))
          ranges.push({
            ...r,
            estimated,
            confirmed,
            status:
              estimated.length > 1 || confirmed.length > 1
                ? 'ambiguous'
                : confirmed.length
                  ? 'covered'
                  : 'uncovered',
          })
        })
      }
      if (ranges.some((r) => r.status === 'ambiguous')) reasons.push('OVERLAPPING_COVERAGE')
      const ambiguous = reasons.length > 0
      const remainingEstimateAmount = sum(
        ranges
          .filter((r) => r.status === 'uncovered')
          .flatMap((r) => r.estimated.map((a) => a.amount)),
      )
      const replacedEstimateAmount = sum(
        ranges
          .filter((r) => r.status === 'covered')
          .flatMap((r) => r.estimated.map((a) => a.amount)),
      )
      const confirmedAmount = sum(
        ranges
          .filter((r) => r.status === 'covered')
          .flatMap((r) => r.confirmed.map((a) => a.amount)),
      )
      const adjustmentAmount = sum(adjustments.map((r) => r.amount))
      return {
        key,
        currency: grouped[0]!.currency,
        recognitionBasis: grouped[0]!.recognitionBasis,
        economicEventKey: grouped[0]!.economicEventKey,
        period: grouped[0]!.period,
        rows: grouped,
        ranges,
        adjustments,
        reasons,
        ambiguous,
        remainingEstimateAmount: ambiguous ? null : remainingEstimateAmount,
        replacedEstimateAmount: ambiguous ? null : replacedEstimateAmount,
        confirmedAmount: ambiguous ? null : confirmedAmount,
        adjustmentAmount,
        knownAmount: ambiguous
          ? null
          : sum([remainingEstimateAmount, confirmedAmount, adjustmentAmount]),
      }
    })
  return { policyVersion: DECISION_COST_RECONCILIATION_POLICY, groups, wholeTca: false as const }
}
