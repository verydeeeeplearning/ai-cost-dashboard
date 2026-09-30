import {
  isCatalogDate,
  PRICE_DIMENSIONS,
  type PriceConditions,
} from '@/domain/platform/catalog/price-revision'
import { Decimal, MAX_DECIMAL_TEXT_LENGTH } from '@/domain/value-objects/decimal'
import { isCurrencyCode } from '@/domain/value-objects/money'
import type { CandidateIssue } from '@/application/platform/ports/ingestion'
import {
  PRICE_FILE_FIELDS,
  REQUIRED_PRICE_FILE_FIELDS,
  type PriceFileField,
  type RawPriceRow,
} from '@/application/platform/ports/reference-file-parser'

/** 가격 후보의 내용이다. 문제가 없는 값은 정규 형식이고, 문제가 있는 값은 원래 문자열을 그대로 보존한다. */
export interface PriceCandidatePayload {
  readonly provider: string
  readonly channel: string
  readonly modelId: string
  readonly optionId: string
  readonly region: string | null
  readonly dimension: string
  readonly unitQuantity: string
  readonly rate: string
  readonly currency: string
  readonly conditions: PriceConditions
  readonly effectiveFrom: string | null
  readonly effectiveUntil: string | null
  readonly effectiveDateStatus: 'confirmed' | 'unknown'
  readonly sourceRef: string | null
}

export interface NormalizedPriceCandidate {
  readonly rowNumber: number
  readonly logicalKey: string
  readonly payload: PriceCandidatePayload
  readonly issues: readonly CandidateIssue[]
}

const MAX_TEXT_LENGTH = 200
const MAX_SOURCE_REF_LENGTH = 1_000
const MAX_LOGICAL_KEY_LENGTH = 200
const BILLING_PERIODS: readonly string[] = ['hour', 'month', 'year', 'one_time']

/**
 * 파일에서 읽은 가격 행을 가격 후보로 정규화한다(UC46). 발행을 막는 문제(blocking)와 검토자가 확인할 경고(warning)를
 * 구분해 기록하고, 문제가 있어도 행을 버리지 않는다. 따라서 검토자는 원래 값과 문제를 함께 비교할 수 있다.
 */
export function normalizePriceRow(row: RawPriceRow): NormalizedPriceCandidate {
  const values = row.values
  const issues: CandidateIssue[] = []
  const block = (code: string, field: PriceFileField) =>
    issues.push({ code, severity: 'blocking', field })
  const warn = (code: string, field: PriceFileField) =>
    issues.push({ code, severity: 'warning', field })

  for (const field of PRICE_FILE_FIELDS) {
    const limit = field === 'sourceRef' ? MAX_SOURCE_REF_LENGTH : MAX_TEXT_LENGTH
    if (values[field].length > limit) block('VALUE_TOO_LONG', field)
    else if (field !== 'sourceRef' && /[\u0000-\u001f]/.test(values[field]))
      block('CONTROL_CHARACTER', field)
  }
  for (const field of REQUIRED_PRICE_FILE_FIELDS)
    if (values[field] === '') block('MISSING_VALUE', field)

  if (
    values.dimension !== '' &&
    !(PRICE_DIMENSIONS as readonly string[]).includes(values.dimension)
  )
    block('PRICE_UNIT_UNKNOWN', 'dimension')
  const unitQuantity = decimalOf(
    values.unitQuantity,
    (value) => value.isPositive() && value.isInteger(),
  )
  if (values.unitQuantity !== '' && unitQuantity === null) block('INVALID_DECIMAL', 'unitQuantity')
  const rate = decimalOf(values.rate, (value) => !value.isNegative())
  if (values.rate !== '' && rate === null) block('INVALID_DECIMAL', 'rate')
  if (values.currency !== '' && !isCurrencyCode(values.currency))
    block('INVALID_CURRENCY', 'currency')

  const effectiveFrom = dateOf(values.effectiveFrom)
  const effectiveUntil = dateOf(values.effectiveUntil)
  if (effectiveFrom === undefined) block('INVALID_DATE', 'effectiveFrom')
  if (effectiveUntil === undefined) block('INVALID_DATE', 'effectiveUntil')
  if (effectiveFrom && effectiveUntil && effectiveFrom >= effectiveUntil)
    block('EFFECTIVE_PERIOD_INVALID', 'effectiveUntil')

  const conditions = conditionsOf(values, (field) => block('PRICE_CONDITION_UNSUPPORTED', field))
  if (rate?.isZero()) warn('ZERO_PRICE_UNVERIFIED', 'rate')
  if (values.effectiveFrom === '') warn('EFFECTIVE_DATE_UNKNOWN', 'effectiveFrom')
  if (values.sourceRef === '') warn('SOURCE_REF_MISSING', 'sourceRef')

  const region = values.region === '' ? null : values.region
  return {
    rowNumber: row.rowNumber,
    logicalKey: logicalKeyOf(values, region, conditions),
    issues: sortByField(issues),
    payload: {
      provider: values.provider,
      channel: values.channel,
      modelId: values.modelId,
      optionId: values.optionId === '' ? `${values.channel}:${values.modelId}` : values.optionId,
      region,
      dimension: values.dimension,
      unitQuantity: unitQuantity?.toString() ?? values.unitQuantity,
      rate: rate?.toString() ?? values.rate,
      currency: values.currency,
      conditions,
      effectiveFrom: effectiveFrom ?? (values.effectiveFrom === '' ? null : values.effectiveFrom),
      effectiveUntil:
        effectiveUntil ?? (values.effectiveUntil === '' ? null : values.effectiveUntil),
      effectiveDateStatus: values.effectiveFrom === '' ? 'unknown' : 'confirmed',
      sourceRef: values.sourceRef === '' ? null : values.sourceRef,
    },
  }
}

/** 빈 값과 형식이 틀린 값은 null이다. 지수 표기, 쉼표, '+' 부호는 형식 오류다. */
function decimalOf(text: string, accept: (value: Decimal) => boolean): Decimal | null {
  if (text === '' || text.length > MAX_DECIMAL_TEXT_LENGTH) return null
  try {
    const value = Decimal.parse(text)
    return accept(value) ? value : null
  } catch {
    return null
  }
}

/** 빈 값은 null, 유효한 날짜는 날짜 문자열, 틀린 날짜는 undefined다. */
function dateOf(text: string): string | null | undefined {
  if (text === '') return null
  return isCatalogDate(text) ? text : undefined
}

function integerOf(text: string, minimum: number): number | null {
  if (!/^\d{1,15}$/.test(text)) return null
  const value = Number(text)
  return Number.isSafeInteger(value) && value >= minimum ? value : null
}

/** 확인한 가격 조건만 기록한다. 해석할 수 없는 조건 값은 발행을 막는 문제로 표시한다. */
function conditionsOf(
  values: RawPriceRow['values'],
  unsupported: (field: PriceFileField) => void,
): PriceConditions {
  const conditions: {
    batch?: boolean
    contextTokens?: { from: number; until: number | null }
    commitmentMonths?: number
    billingPeriod?: 'hour' | 'month' | 'year' | 'one_time'
  } = {}
  if (values.batch !== '') {
    if (values.batch === 'true' || values.batch === 'false')
      conditions.batch = values.batch === 'true'
    else unsupported('batch')
  }
  if (values.contextFrom !== '' || values.contextUntil !== '') {
    const from = values.contextFrom === '' ? 0 : integerOf(values.contextFrom, 0)
    const until = values.contextUntil === '' ? null : integerOf(values.contextUntil, 1)
    if (from === null || (values.contextUntil !== '' && (until === null || until <= from)))
      unsupported(from === null ? 'contextFrom' : 'contextUntil')
    else conditions.contextTokens = { from, until }
  }
  if (values.commitmentMonths !== '') {
    const months = integerOf(values.commitmentMonths, 1)
    if (months === null) unsupported('commitmentMonths')
    else conditions.commitmentMonths = months
  }
  if (values.billingPeriod !== '') {
    if (BILLING_PERIODS.includes(values.billingPeriod))
      conditions.billingPeriod = values.billingPeriod as NonNullable<
        PriceConditions['billingPeriod']
      >
    else unsupported('billingPeriod')
  }
  return conditions
}

/** 같은 가격 항목을 구분하는 키다. 채널, 모델, 과금 항목에 리전과 가격 조건을 덧붙인다. */
function logicalKeyOf(
  values: RawPriceRow['values'],
  region: string | null,
  conditions: PriceConditions,
): string {
  let key = `${values.channel}:${values.modelId}:${values.dimension}`
  if (region !== null) key += `@${region}`
  if (conditions.batch === true) key += ':batch'
  if (conditions.contextTokens !== undefined)
    key += `:ctx${conditions.contextTokens.from}-${conditions.contextTokens.until ?? ''}`
  if (conditions.commitmentMonths !== undefined) key += `:commit${conditions.commitmentMonths}`
  if (conditions.billingPeriod !== undefined) key += `:${conditions.billingPeriod}`
  return key.toLowerCase().slice(0, MAX_LOGICAL_KEY_LENGTH)
}

function sortByField(issues: readonly CandidateIssue[]): CandidateIssue[] {
  const order = (issue: CandidateIssue) => PRICE_FILE_FIELDS.indexOf(issue.field as PriceFileField)
  return [...issues].sort((left, right) => order(left) - order(right))
}
