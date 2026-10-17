import { InvalidInputError } from '@/domain/errors/domain-error'
import { Decimal } from '@/domain/value-objects/decimal'
import {
  assertEnterprisePeriod,
  assertEnterpriseScope,
  assertEnterpriseTimestamp,
  assertEnterpriseUuid,
  parseEnterpriseDecimal,
  type EnterpriseScope,
  type EnterprisePeriod,
} from './context'
import { assertEnterpriseRevision, type EnterpriseRevision } from './revision'
import { COMMERCIAL_BILLING_UNITS, type CommercialBillingUnit } from './service-commercial-plan'
export interface RevenueRow {
  readonly transactionKey: string
  readonly transactionAt: string
  readonly servicePeriod: EnterprisePeriod
  readonly currency: string
  readonly gross: string
  readonly discount: string
  readonly refund: string
  readonly recognized: string
  readonly recognitionPolicy: 'cash_received' | 'service_period'
  readonly unit: CommercialBillingUnit
  readonly quantity: string
}
export interface RevenueDatasetFields {
  readonly serviceId: string
  readonly definitionRevisionId: string
  readonly segmentRevisionId: string
  readonly sourceImportId: string
  readonly sourceHash: string
  readonly mappingRevisionId: string
  readonly period: EnterprisePeriod
  readonly records: readonly RevenueRow[]
  readonly completeness: 'complete' | 'partial'
  readonly missingScope: string | null
  readonly datumBasis: 'assumed' | 'observed'
  readonly syntheticDependency: boolean
}
export interface RevenueDatasetRevision
  extends RevenueDatasetFields, EnterpriseScope, EnterpriseRevision {}
export function assertRevenueRow(row: RevenueRow): void {
  if (!COMMERCIAL_BILLING_UNITS.includes(row.unit))
    throw new InvalidInputError('unit', '지원하는 매출 청구 단위가 필요합니다.')
  assertEnterpriseTimestamp(row.transactionAt, 'transactionAt')
  assertEnterprisePeriod(row.servicePeriod)
  if (!row.transactionKey.trim() || !/^[A-Z]{3}$/.test(row.currency))
    throw new InvalidInputError('transactionKey', '매출의 거래 키와 원통화가 필요합니다.')
  for (const f of ['gross', 'discount', 'refund', 'recognized', 'quantity'] as const)
    if (parseEnterpriseDecimal(row[f], f).isNegative())
      throw new InvalidInputError(f, '매출·할인·환불은 분리된 음수 아닌 원금액입니다.')
  if (
    parseEnterpriseDecimal(row.discount)
      .plus(parseEnterpriseDecimal(row.refund))
      .compare(parseEnterpriseDecimal(row.gross)) > 0
  )
    throw new InvalidInputError('refund', '할인과 환불 합은 원매출을 초과할 수 없습니다.')
  if (
    parseEnterpriseDecimal(row.recognized).compare(
      parseEnterpriseDecimal(row.gross)
        .minus(parseEnterpriseDecimal(row.discount))
        .minus(parseEnterpriseDecimal(row.refund)),
    ) > 0
  )
    throw new InvalidInputError('recognized', '인식 매출은 할인·환불 후 금액을 초과할 수 없습니다.')
}
export function assertRevenueDataset(value: RevenueDatasetRevision): void {
  assertEnterpriseRevision(value)
  assertEnterpriseScope(value)
  assertEnterprisePeriod(value.period)
  for (const f of [
    'serviceId',
    'definitionRevisionId',
    'segmentRevisionId',
    'sourceImportId',
    'mappingRevisionId',
  ] as const)
    assertEnterpriseUuid(value[f], f)
  if (!/^[a-f0-9]{64}$/.test(value.sourceHash) || value.records.length > 10000)
    throw new InvalidInputError('sourceHash', '원문 hash와 행 상한을 확인해야 합니다.')
  if (value.datumBasis === 'observed' && (value.syntheticDependency || value.dataMode === 'demo'))
    throw new InvalidInputError('datumBasis', '합성 매출을 실매출로 승격할 수 없습니다.')
  if (value.completeness === 'partial' && !value.missingScope?.trim())
    throw new InvalidInputError('missingScope', '부분 매출의 누락 범위를 표시해야 합니다.')
  const keys = new Set<string>()
  for (const row of value.records) {
    assertRevenueRow(row)
    if (keys.has(row.transactionKey))
      throw new InvalidInputError('transactionKey', '같은 거래를 중복 합산할 수 없습니다.')
    keys.add(row.transactionKey)
  }
}
export function summarizeRevenue(
  value: RevenueDatasetRevision,
  basis: {
    readonly period: EnterprisePeriod
    readonly currency: string
    readonly unit: RevenueRow['unit']
    readonly recognitionPolicy: RevenueRow['recognitionPolicy']
  },
) {
  assertRevenueDataset(value)
  const unknown = (reasonCode: string) => ({ status: 'unknown' as const, reasonCode })
  if (
    value.period.start !== basis.period.start ||
    value.period.end !== basis.period.end ||
    value.period.timeZone !== basis.period.timeZone
  )
    return unknown('REVENUE_PERIOD_MISMATCH')
  if (value.completeness === 'partial') return unknown('REVENUE_PARTIAL')
  if (value.records.length === 0) return unknown('REVENUE_MISSING')
  let revenue = Decimal.ZERO
  for (const row of value.records) {
    if (
      row.currency !== basis.currency ||
      row.unit !== basis.unit ||
      row.recognitionPolicy !== basis.recognitionPolicy
    )
      return unknown('REVENUE_BASIS_MISMATCH')
    if (row.recognitionPolicy === 'service_period') {
      if (
        row.servicePeriod.start !== basis.period.start ||
        row.servicePeriod.end !== basis.period.end ||
        row.servicePeriod.timeZone !== basis.period.timeZone
      )
        return unknown('REVENUE_PERIOD_MISMATCH')
    } else if (
      Date.parse(row.transactionAt) < Date.parse(basis.period.start) ||
      Date.parse(row.transactionAt) >= Date.parse(basis.period.end)
    )
      return unknown('REVENUE_PERIOD_MISMATCH')
    revenue = revenue.plus(parseEnterpriseDecimal(row.recognized))
  }
  return {
    status: 'calculated' as const,
    revenue: revenue.toString(),
    currency: basis.currency,
    basis: value.datumBasis,
    syntheticDependency: value.syntheticDependency,
  }
}
