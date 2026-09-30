import { isCurrencyCode } from '@/domain/value-objects/money'
import { Decimal } from '@/domain/value-objects/decimal'

/** 실적 레코드 종류다. 비용(cost)과 사용량(usage)은 서로 다른 지표이므로 합산하지 않는다. */
export const ACTUAL_RECORD_KINDS = ['cost', 'usage'] as const
export type ActualRecordKind = (typeof ACTUAL_RECORD_KINDS)[number]

/**
 * 비용 종류다(D11). 공급업체 보고 비용, 확정 청구 비용, 사용량 기반 추정 비용은 같은 기간이라도 서로 합산하지 않는다.
 * 사용량에 공개 단가를 곱한 금액은 추정 비용이며, 실제 청구로 표시하지 않는다.
 */
export const ACTUAL_COST_KINDS = ['reported_cost', 'invoiced_cost', 'usage_estimate'] as const
export type ActualCostKind = (typeof ACTUAL_COST_KINDS)[number]

/** 비용 구성 요소다(D11). 세금·크레딧·환불은 사용 요금(charge)과 별도 항목이다. */
export const ACTUAL_COMPONENTS = ['charge', 'tax', 'credit', 'refund'] as const
export type ActualComponent = (typeof ACTUAL_COMPONENTS)[number]

/** 집계 단위다. 일별은 UTC 하루, 월별은 달의 첫날부터 다음 달 첫날까지다. 다른 기간은 지원하지 않는다. */
export const ACTUAL_GRAINS = ['day', 'month'] as const
export type ActualGrain = (typeof ACTUAL_GRAINS)[number]

/** 정규화 전의 실적 행이다. 빈 값은 빈 문자열이며, 규칙 검사 전에는 0으로 바꾸지 않는다. */
export interface ActualRecordFields {
  readonly recordKind: string
  /** 기간 시작일(YYYY-MM-DD, 포함)이다. */
  readonly periodStart: string
  /** 기간 종료일(YYYY-MM-DD, 제외)이다. */
  readonly periodEnd: string
  readonly costKind: string
  readonly component: string
  readonly amount: string
  readonly currency: string
  readonly quantity: string
  readonly unit: string
}

/** 실적 행의 문제다. field는 공통 CSV의 열 이름(snake_case)이다. */
export interface ActualRecordIssue {
  readonly field: string
  readonly code: string
}

const DATE = /^\d{4}-\d{2}-\d{2}$/
const DAY_MS = 86_400_000
const MAX_UNIT_LENGTH = 40

function dateOf(text: string): Date | null {
  if (!DATE.test(text)) return null
  const date = new Date(`${text}T00:00:00.000Z`)
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== text ? null : date
}

function decimalOf(text: string): Decimal | null {
  try {
    return Decimal.parse(text)
  } catch {
    return null
  }
}

const includes = <T extends string>(values: readonly T[], value: string): value is T =>
  (values as readonly string[]).includes(value)

/** [시작, 종료) 기간의 집계 단위다. 하루 또는 달력 한 달이 아니거나 날짜가 틀리면 null이다. */
export function actualGrainOf(periodStart: string, periodEnd: string): ActualGrain | null {
  const start = dateOf(periodStart)
  const end = dateOf(periodEnd)
  if (start === null || end === null) return null
  if (end.getTime() - start.getTime() === DAY_MS) return 'day'
  const nextMonth = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1))
  return start.getUTCDate() === 1 && end.getTime() === nextMonth.getTime() ? 'month' : null
}

function periodIssues(fields: ActualRecordFields): ActualRecordIssue[] {
  const start = dateOf(fields.periodStart)
  const end = dateOf(fields.periodEnd)
  if (start === null) return [{ field: 'period_start', code: 'PERIOD_INVALID' }]
  if (end === null || end <= start) return [{ field: 'period_end', code: 'PERIOD_INVALID' }]
  return actualGrainOf(fields.periodStart, fields.periodEnd) === null
    ? [{ field: 'period_end', code: 'PERIOD_GRAIN_UNSUPPORTED' }]
    : []
}

function costIssues(fields: ActualRecordFields): ActualRecordIssue[] {
  const issues: ActualRecordIssue[] = []
  if (!includes(ACTUAL_COST_KINDS, fields.costKind))
    issues.push({ field: 'cost_kind', code: 'COST_KIND_INVALID' })
  const component = includes(ACTUAL_COMPONENTS, fields.component) ? fields.component : null
  if (component === null) issues.push({ field: 'component', code: 'COMPONENT_INVALID' })
  const amount = fields.amount === '' ? null : decimalOf(fields.amount)
  if (fields.amount === '') issues.push({ field: 'amount', code: 'AMOUNT_REQUIRED' })
  else if (amount === null) issues.push({ field: 'amount', code: 'AMOUNT_INVALID' })
  else if (component === 'credit' || component === 'refund') {
    // 크레딧·환불은 음수로 기록한다. 같은 금액을 양수와 음수로 적는 두 표기를 함께 허용하지 않는다.
    if (amount.isPositive()) issues.push({ field: 'amount', code: 'CREDIT_SIGN' })
  } else if (amount.isNegative()) issues.push({ field: 'amount', code: 'NEGATIVE_AMOUNT' })
  if (!isCurrencyCode(fields.currency)) issues.push({ field: 'currency', code: 'CURRENCY_INVALID' })
  return issues
}

function usageIssues(fields: ActualRecordFields): ActualRecordIssue[] {
  const issues: ActualRecordIssue[] = []
  const mixed = (['amount', 'currency', 'costKind', 'component'] as const).find(
    (key) => fields[key] !== '',
  )
  if (mixed !== undefined)
    issues.push({
      field: mixed === 'costKind' ? 'cost_kind' : mixed,
      code: 'COST_FIELDS_IN_USAGE',
    })
  const quantity = fields.quantity === '' ? null : decimalOf(fields.quantity)
  if (fields.quantity === '') issues.push({ field: 'quantity', code: 'QUANTITY_REQUIRED' })
  else if (quantity === null || quantity.isNegative())
    issues.push({ field: 'quantity', code: 'QUANTITY_INVALID' })
  const unit = fields.unit.trim()
  if (unit === '' || unit.length > MAX_UNIT_LENGTH)
    issues.push({ field: 'unit', code: 'UNIT_REQUIRED' })
  return issues
}

/**
 * 실적 행 1개의 규칙 위반을 반환한다(2C 7-1). 기간은 [시작, 종료) UTC 날짜이며 하루 또는 달력 한 달이어야 한다. 비용
 * 행은 비용 종류·구성 요소·금액·통화가 필요하고, 음수 금액은 크레딧·환불에만 허용한다. 사용량 행은 0 이상의 수량과
 * 단위가 필요하며, 비용 필드를 함께 적을 수 없다. 비어 있는 금액·수량을 0으로 바꾸지 않는다.
 */
export function actualRecordIssues(fields: ActualRecordFields): readonly ActualRecordIssue[] {
  if (!includes(ACTUAL_RECORD_KINDS, fields.recordKind))
    return [{ field: 'record_kind', code: 'RECORD_KIND_INVALID' }]
  return [
    ...periodIssues(fields),
    ...(fields.recordKind === 'cost' ? costIssues(fields) : usageIssues(fields)),
  ]
}
