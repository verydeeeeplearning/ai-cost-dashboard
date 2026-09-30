import { PlatformDomainError } from '@/domain/platform/platform-error'
import type { PermissionScope } from '@/domain/platform/access/permissions'
import {
  requireNonNegative,
  requirePositiveInteger,
  requireText,
} from '@/domain/shared/input-guards'
import { Decimal, MAX_DECIMAL_TEXT_LENGTH } from '@/domain/value-objects/decimal'
import { isCurrencyCode } from '@/domain/value-objects/money'
import { priceMarketOf, type PriceMarketInput } from '@/domain/value-objects/vendor-price-key'

export type ReferenceScope = PermissionScope
export const PRICE_DIMENSIONS = [
  'input_token',
  'output_token',
  'cache_read',
  'cache_write',
  'request',
  'gpu_hour',
  'gpu_month',
  'seat_month',
  'purchase',
] as const
export type PriceDimension = (typeof PRICE_DIMENSIONS)[number]

/** UTC 요일은 일요일 0부터 토요일 6까지이며, 종료 분은 구간에 포함하지 않는다. */
export interface UtcPriceWindow {
  readonly weekdays: readonly number[]
  readonly startMinute: number
  readonly endMinute: number
  readonly priority: number
}
export interface PriceConditions {
  readonly commitmentMonths?: number
  /** 구성 단위 1개의 약정 전체 선납액이다. 시간·월 단위 수량으로 나누지 않는다. */
  readonly upfrontAmount?: string
  readonly billingPeriod?: 'hour' | 'month' | 'year' | 'one_time'
  readonly contextTokens?: { readonly from: number; readonly until: number | null }
  readonly utcWindows?: readonly UtcPriceWindow[]
  readonly batch?: boolean
  readonly cacheTtlSeconds?: number
  readonly minimumSeats?: number
  readonly gpusPerUnit?: number
  readonly combinableDiscounts?: readonly ('batch' | 'cache' | 'commitment')[]
}
export interface PriceRevision {
  readonly id: string
  readonly scope: ReferenceScope
  readonly logicalKey: string
  readonly modelId: string | null
  readonly optionId: string
  readonly provider: string
  readonly channel: string
  readonly region: string | null
  readonly dimension: PriceDimension
  readonly unitQuantity: string
  readonly rate: string
  readonly currency: string
  readonly conditions: PriceConditions
  readonly effectiveFrom: string | null
  readonly effectiveUntil: string | null
  readonly effectiveDateStatus: 'confirmed' | 'unknown'
  readonly evidenceIds: readonly string[]
  readonly conversionFxRevisionId: string | null
  /**
   * 공급업체별 비교의 시장 차원(판매 경로, 양자화, 서비스 등급, 가격 종류)이다. 생략하면 직판·표준·목록가이며,
   * 기존 개정의 내용 해시를 바꾸지 않도록 값이 있을 때만 원문에 저장한다.
   */
  readonly market?: PriceMarketInput
  readonly contentHash: string
}

function invalid(message: string): never {
  throw new PlatformDomainError('VALIDATION_FAILED', message)
}
function boundedText(value: string, field: string): void {
  if (typeof value !== 'string' || value.length > 200 || /[\u0000-\u001f]/.test(value))
    invalid(`${field} 값은 제어 문자가 없는 1~200자 문자열이어야 한다.`)
  requireText(value, field)
}
function priceDecimal(value: string, field: string): Decimal {
  if (typeof value !== 'string' || value.length > MAX_DECIMAL_TEXT_LENGTH)
    invalid(`${field} 값은 ${MAX_DECIMAL_TEXT_LENGTH}자 이하의 10진 문자열이어야 한다.`)
  return Decimal.parse(value)
}
function quantity(value: string): Decimal {
  const result = priceDecimal(value, 'unitQuantity')
  requirePositiveInteger(result, 'unitQuantity')
  return result
}
export function isCatalogDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}
function knownKeys(value: object, keys: readonly string[]): void {
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    invalid('가격 조건은 확인한 필드로 구성한 객체여야 한다.')
  if (Object.keys(value).some((key) => !keys.includes(key)))
    invalid('알려지지 않은 가격 조건은 검토해야 한다.')
}
function integer(value: number, minimum: number, maximum = Number.MAX_SAFE_INTEGER): void {
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum)
    invalid(`가격 조건의 정수 값은 ${minimum} 이상 ${maximum} 이하여야 한다.`)
}
function conditionsOf(input: PriceConditions): PriceConditions {
  knownKeys(input, [
    'commitmentMonths',
    'upfrontAmount',
    'billingPeriod',
    'contextTokens',
    'utcWindows',
    'batch',
    'cacheTtlSeconds',
    'minimumSeats',
    'gpusPerUnit',
    'combinableDiscounts',
  ])
  for (const value of [
    input.commitmentMonths,
    input.cacheTtlSeconds,
    input.minimumSeats,
    input.gpusPerUnit,
  ])
    if (value !== undefined) integer(value, 1)
  if (input.upfrontAmount !== undefined) {
    requireNonNegative(priceDecimal(input.upfrontAmount, 'upfrontAmount'), 'upfrontAmount')
    if (input.commitmentMonths === undefined) invalid('선납 가격은 실제 약정 개월을 확인해야 한다.')
  }
  if (
    input.billingPeriod !== undefined &&
    !['hour', 'month', 'year', 'one_time'].includes(input.billingPeriod)
  )
    invalid('결제 주기를 확인해야 한다.')
  if (input.batch !== undefined && typeof input.batch !== 'boolean')
    invalid('배치 조건은 불리언 값이어야 한다.')
  if (input.contextTokens !== undefined) {
    knownKeys(input.contextTokens, ['from', 'until'])
    integer(input.contextTokens.from, 0)
    if (input.contextTokens.until !== null)
      integer(input.contextTokens.until, input.contextTokens.from + 1)
  }
  if (input.utcWindows !== undefined) {
    if (!Array.isArray(input.utcWindows) || input.utcWindows.length === 0)
      invalid('UTC 조건에는 1개 이상의 시간 구간이 필요하다.')
    for (const window of input.utcWindows) {
      knownKeys(window, ['weekdays', 'startMinute', 'endMinute', 'priority'])
      if (
        !Array.isArray(window.weekdays) ||
        window.weekdays.length === 0 ||
        new Set(window.weekdays).size !== window.weekdays.length
      )
        invalid('UTC 요일에는 중복 없는 1개 이상의 요일이 필요하다.')
      for (const weekday of window.weekdays) integer(weekday, 0, 6)
      integer(window.startMinute, 0, 1439)
      integer(window.endMinute, 0, 1440)
      integer(window.priority, 0)
      if (window.startMinute === window.endMinute) invalid('UTC 시간 구간이 비어 있다.')
    }
  }
  if (
    input.combinableDiscounts !== undefined &&
    (!Array.isArray(input.combinableDiscounts) ||
      input.combinableDiscounts.some(
        (value) => !['batch', 'cache', 'commitment'].includes(value),
      ) ||
      new Set(input.combinableDiscounts).size !== input.combinableDiscounts.length)
  )
    invalid('할인 조합은 중복 없는 배치·캐시·약정 조건이어야 한다.')
  return Object.freeze({
    ...input,
    ...(input.contextTokens === undefined
      ? {}
      : { contextTokens: Object.freeze({ ...input.contextTokens }) }),
    ...(input.utcWindows === undefined
      ? {}
      : {
          utcWindows: Object.freeze(
            input.utcWindows.map((window) =>
              Object.freeze({ ...window, weekdays: Object.freeze([...window.weekdays]) }),
            ),
          ),
        }),
    ...(input.combinableDiscounts === undefined
      ? {}
      : { combinableDiscounts: Object.freeze([...input.combinableDiscounts]) }),
  })
}

/** 원문 가격과 조건을 검증하고, 호출자가 원본을 변경해도 개정 내용이 바뀌지 않게 보관한다. */
export function priceRevisionOf(input: PriceRevision): PriceRevision {
  for (const field of ['id', 'logicalKey', 'optionId', 'provider', 'channel'] as const)
    boundedText(input[field], field)
  for (const field of ['modelId', 'region', 'conversionFxRevisionId'] as const)
    if (input[field] !== null) boundedText(input[field], field)
  knownKeys(
    input.scope,
    input.scope?.kind === 'organization' ? ['kind', 'organizationId'] : ['kind'],
  )
  if (input.scope.kind === 'organization') boundedText(input.scope.organizationId, 'organizationId')
  else if (input.scope.kind !== 'public') invalid('가격 개정의 범위를 확인해야 한다.')
  if (!(PRICE_DIMENSIONS as readonly string[]).includes(input.dimension))
    invalid('과금 항목을 확인해야 한다.')
  quantity(input.unitQuantity)
  requireNonNegative(priceDecimal(input.rate, 'rate'), 'rate')
  if (!isCurrencyCode(input.currency)) invalid('통화는 대문자 3자리 코드여야 한다.')
  if (!/^[a-f0-9]{64}$/.test(input.contentHash))
    invalid('가격 내용 해시는 SHA-256 형식이어야 한다.')
  if (
    !Array.isArray(input.evidenceIds) ||
    input.evidenceIds.length === 0 ||
    new Set(input.evidenceIds).size !== input.evidenceIds.length
  )
    invalid('가격 개정은 중복 없는 원문 근거를 1개 이상 가져야 한다.')
  for (const id of input.evidenceIds) boundedText(id, 'evidenceId')
  for (const value of [input.effectiveFrom, input.effectiveUntil])
    if (value !== null && !isCatalogDate(value))
      invalid('가격 적용일은 유효한 YYYY-MM-DD 날짜여야 한다.')
  if (
    (input.effectiveDateStatus === 'confirmed' && input.effectiveFrom === null) ||
    (input.effectiveDateStatus === 'unknown' && input.effectiveFrom !== null) ||
    !['confirmed', 'unknown'].includes(input.effectiveDateStatus)
  )
    invalid('가격 적용일과 확인 상태가 일치해야 한다.')
  if (
    input.effectiveFrom !== null &&
    input.effectiveUntil !== null &&
    input.effectiveFrom >= input.effectiveUntil
  )
    invalid('가격 적용 종료일은 시작일보다 늦어야 한다.')
  if (input.market !== undefined) marketOf(input.market)
  return Object.freeze({
    ...input,
    scope: Object.freeze({ ...input.scope }),
    conditions: conditionsOf(input.conditions),
    evidenceIds: Object.freeze([...input.evidenceIds]),
    ...(input.market === undefined ? {} : { market: Object.freeze({ ...input.market }) }),
  })
}

/** 시장 차원의 형식 오류를 가격 개정의 검증 오류로 바꾼다. */
export function marketOf(market: PriceMarketInput | undefined) {
  try {
    return priceMarketOf(market)
  } catch (cause) {
    return invalid(cause instanceof Error ? cause.message : '가격의 시장 차원을 확인해야 한다.')
  }
}

/** 같은 과금 항목의 단위 수량만 바꾸며, 소수 12자리 밖의 값을 반올림해 가격으로 수용하지 않는다. */
export function pricePerQuantity(price: PriceRevision, targetQuantity: string): Decimal {
  const source = quantity(price.unitQuantity)
  const target = quantity(targetQuantity)
  const rate = priceDecimal(price.rate, 'rate')
  requireNonNegative(rate, 'rate')
  const numerator = rate.times(target)
  const converted = numerator.dividedBy(source)
  if (!converted.times(source).equals(numerator))
    invalid('단위 환산 값을 소수 12자리로 정확하게 표현할 수 없어 검토해야 한다.')
  return converted
}
