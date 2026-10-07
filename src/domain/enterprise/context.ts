import { InvalidInputError } from '@/domain/errors/domain-error'
import { Decimal, MAX_DECIMAL_TEXT_LENGTH } from '@/domain/value-objects/decimal'
import { isCurrencyCode, Money } from '@/domain/value-objects/money'

export type EnterpriseDataMode = 'demo' | 'customer'

/** 조직 식별만으로 권한을 인정하지 않는다. 현재 접근 검증은 유스케이스가 담당한다. */
export interface EnterpriseScope {
  readonly organizationId: string
  readonly dataMode: EnterpriseDataMode
}

/** 시작을 포함하고 종료를 제외하는 시간 구간이다. 월 정책은 사용하는 자료군이 고정한다. */
export interface EnterprisePeriod {
  readonly start: string
  readonly end: string
  readonly timeZone: string
}

export const ENTERPRISE_QUANTITY_UNITS = [
  'item',
  'request',
  'token',
  'gpu_hour',
  'person_minute',
  'person_hour',
] as const
export type EnterpriseQuantityUnit = (typeof ENTERPRISE_QUANTITY_UNITS)[number]

export interface EnterpriseQuantity {
  readonly value: string
  readonly unit: EnterpriseQuantityUnit
  readonly period: EnterprisePeriod
  readonly populationId: string
}

export const ENTERPRISE_RECOGNITION_BASES = [
  'cash',
  'period_cost',
  'commitment',
  'incremental',
  'avoidable',
] as const
export type EnterpriseRecognitionBasis = (typeof ENTERPRISE_RECOGNITION_BASES)[number]

/** 비용 상태는 기존 CostValue를 사용한다. 이 자료형은 값이 있는 금액의 입력 계약이다. */
export interface EnterpriseMoney {
  readonly amount: string
  readonly currency: string
  readonly recognitionBasis: EnterpriseRecognitionBasis
}

export const ENTERPRISE_SOURCE_KINDS = [
  'official_price',
  'public_benchmark',
  'public_statistics',
  'editorial_assessment',
  'organization_invoice',
  'telemetry',
  'labor_record',
  'commercial_contract',
  'user_assumption',
  'synthetic_fixture',
] as const
export type EnterpriseSourceKind = (typeof ENTERPRISE_SOURCE_KINDS)[number]

interface FixedEvidenceRef {
  readonly dataType: EnterpriseSourceKind
  readonly revisionId: string
  readonly applicabilityRevisionId: string
}

export type EnterpriseEvidenceRef =
  | (FixedEvidenceRef & { readonly scope: 'public' })
  | (FixedEvidenceRef & EnterpriseScope & { readonly scope: 'organization' })

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const FIXED_PUBLIC_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/
const TIMESTAMP_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?(Z|[+-]\d{2}:\d{2})$/

// 유효한 IANA 이름 확인만 재사용한다. 날짜·시각·기간 검사는 매 호출에 수행한다.
const validatedTimeZones = new Set<string>()
const TIME_ZONE_CACHE_LIMIT = 128

export function assertEnterpriseUuid(value: string, field = 'id'): void {
  if (typeof value !== 'string' || !UUID_PATTERN.test(value)) {
    throw new InvalidInputError(field, '식별자는 유효한 UUID여야 한다.')
  }
}

export function assertEnterpriseScope(scope: EnterpriseScope): void {
  assertEnterpriseUuid(scope.organizationId, 'organizationId')
  if (scope.dataMode !== 'demo' && scope.dataMode !== 'customer') {
    throw new InvalidInputError('dataMode', '자료 모드는 demo 또는 customer여야 한다.')
  }
}

export function assertSameEnterpriseScope(
  expected: EnterpriseScope,
  actual: EnterpriseScope,
): void {
  assertEnterpriseScope(expected)
  assertEnterpriseScope(actual)
  if (expected.organizationId.toLowerCase() !== actual.organizationId.toLowerCase()) {
    throw new InvalidInputError('organizationId', '다른 조직의 내부 자료를 참조할 수 없다.')
  }
  if (expected.dataMode !== actual.dataMode) {
    throw new InvalidInputError('dataMode', '다른 자료 모드의 내부 개정을 참조할 수 없다.')
  }
}

/** Date.parse의 자동 날짜 보정에 앞서 달력 날짜와 시각을 엄격히 검사한다. */
export function assertEnterpriseTimestamp(value: string, field: string): void {
  const match = typeof value === 'string' ? TIMESTAMP_PATTERN.exec(value) : null
  if (match === null) {
    throw new InvalidInputError(field, '시각은 UTC 또는 명시적 오프셋이 있는 ISO 날짜여야 한다.')
  }
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const hour = Number(match[4])
  const minute = Number(match[5])
  const second = Number(match[6])
  const offset = match[8] ?? ''
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
  const daysInMonth = days[month - 1] ?? 0
  const invalidOffset =
    offset !== 'Z' && (Number(offset.slice(1, 3)) > 23 || Number(offset.slice(4, 6)) > 59)
  if (
    year < 1 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > daysInMonth ||
    hour > 23 ||
    minute > 59 ||
    second > 59 ||
    invalidOffset ||
    !Number.isFinite(Date.parse(value))
  ) {
    throw new InvalidInputError(field, '존재하지 않는 날짜 또는 시각이다.')
  }
}

export function assertEnterprisePeriod(period: EnterprisePeriod): void {
  assertEnterpriseTimestamp(period.start, 'period.start')
  assertEnterpriseTimestamp(period.end, 'period.end')
  if (Date.parse(period.end) <= Date.parse(period.start)) {
    throw new InvalidInputError('period.end', '기간의 종료는 시작보다 뒤여야 한다.')
  }
  if (
    typeof period.timeZone !== 'string' ||
    period.timeZone.trim() !== period.timeZone ||
    /^[+-]/.test(period.timeZone)
  ) {
    throw new InvalidInputError('period.timeZone', '기간의 시간대는 IANA 시간대여야 한다.')
  }
  if (!validatedTimeZones.has(period.timeZone)) {
    try {
      new Intl.DateTimeFormat('en', { timeZone: period.timeZone })
    } catch {
      throw new InvalidInputError('period.timeZone', '기간의 시간대는 유효한 IANA 시간대여야 한다.')
    }
    if (validatedTimeZones.size >= TIME_ZONE_CACHE_LIMIT)
      validatedTimeZones.delete(validatedTimeZones.values().next().value!)
    validatedTimeZones.add(period.timeZone)
  }
}

export function parseEnterpriseDecimal(value: string, field = 'value'): Decimal {
  if (typeof value !== 'string' || value.length > MAX_DECIMAL_TEXT_LENGTH) {
    throw new InvalidInputError(
      field,
      `10진수 문자열은 ${MAX_DECIMAL_TEXT_LENGTH}자 이하여야 한다.`,
    )
  }
  try {
    return Decimal.parse(value)
  } catch {
    throw new InvalidInputError(field, '소수점 이하 12자리까지의 10진수 문자열이어야 한다.')
  }
}

export function assertEnterpriseQuantity(quantity: EnterpriseQuantity): void {
  if (parseEnterpriseDecimal(quantity.value).isNegative()) {
    throw new InvalidInputError('value', '수량은 0 이상이어야 한다.')
  }
  if (!ENTERPRISE_QUANTITY_UNITS.includes(quantity.unit)) {
    throw new InvalidInputError('unit', '지원하지 않는 수량 단위다.')
  }
  if (
    typeof quantity.populationId !== 'string' ||
    quantity.populationId.trim().length === 0 ||
    quantity.populationId.length > 200
  ) {
    throw new InvalidInputError('populationId', '수량의 모집단 식별자가 필요하다.')
  }
  assertEnterprisePeriod(quantity.period)
}

export function assertSameEnterpriseQuantityBasis(
  left: EnterpriseQuantity,
  right: EnterpriseQuantity,
): void {
  assertEnterpriseQuantity(left)
  assertEnterpriseQuantity(right)
  if (
    left.unit !== right.unit ||
    left.populationId !== right.populationId ||
    left.period.timeZone !== right.period.timeZone ||
    Date.parse(left.period.start) !== Date.parse(right.period.start) ||
    Date.parse(left.period.end) !== Date.parse(right.period.end)
  ) {
    throw new InvalidInputError(
      'quantity',
      '단위·기간·모집단이 다른 수량은 명시적 대응 없이 합칠 수 없다.',
    )
  }
}

export function assertEnterpriseMoney(value: EnterpriseMoney): Money {
  const amount = parseEnterpriseDecimal(value.amount, 'amount')
  if (typeof value.currency !== 'string' || !isCurrencyCode(value.currency)) {
    throw new InvalidInputError('currency', '금액에는 대문자 3자리 통화 코드가 필요하다.')
  }
  if (!ENTERPRISE_RECOGNITION_BASES.includes(value.recognitionBasis)) {
    throw new InvalidInputError('recognitionBasis', '금액의 인식 기준이 필요하다.')
  }
  return Money.of(amount, value.currency)
}

export function assertEnterpriseEvidenceRef(
  ref: EnterpriseEvidenceRef,
  scope: EnterpriseScope,
): void {
  assertEnterpriseScope(scope)
  if (!ENTERPRISE_SOURCE_KINDS.includes(ref.dataType)) {
    throw new InvalidInputError('dataType', '근거의 자료 유형이 유효하지 않다.')
  }
  if (ref.scope === 'public') {
    for (const field of ['revisionId', 'applicabilityRevisionId'] as const) {
      if (
        typeof ref[field] !== 'string' ||
        !FIXED_PUBLIC_ID_PATTERN.test(ref[field]) ||
        /^(latest|current|head)$/i.test(ref[field])
      ) {
        throw new InvalidInputError(field, '공개 근거는 정확한 고정 개정 ID가 필요하다.')
      }
    }
    return
  }
  if (ref.scope !== 'organization') {
    throw new InvalidInputError('scope', '근거 범위는 public 또는 organization이어야 한다.')
  }
  assertSameEnterpriseScope(scope, ref)
  assertEnterpriseUuid(ref.revisionId, 'revisionId')
  assertEnterpriseUuid(ref.applicabilityRevisionId, 'applicabilityRevisionId')
}
