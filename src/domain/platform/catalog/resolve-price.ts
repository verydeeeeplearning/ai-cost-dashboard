import { PlatformDomainError } from '@/domain/platform/platform-error'
import { requirePositive, requireText } from '@/domain/shared/input-guards'
import { Decimal } from '@/domain/value-objects/decimal'
import { sameMarket, type PriceMarketInput } from '@/domain/value-objects/vendor-price-key'
import {
  isCatalogDate,
  marketOf,
  pricePerQuantity,
  priceRevisionOf,
  type PriceConditions,
  type PriceDimension,
  type PriceRevision,
  type ReferenceScope,
} from './price-revision'

export interface PriceQuery {
  readonly scope: ReferenceScope
  readonly contractPolicy?: 'contract_required' | 'contract_then_public'
  readonly modelId: string | null
  readonly optionId: string
  readonly provider: string
  readonly channel: string
  readonly region: string | null
  readonly dimension: PriceDimension
  readonly valuationDate: string
  readonly contextTokens?: number
  readonly cacheTtlSeconds?: number
  readonly batch?: boolean
  readonly commitmentMonths?: number
  readonly gpusPerUnit?: number
  readonly billingPeriod?: PriceConditions['billingPeriod']
  /** 공급업체별 비교의 시장 차원이다. 생략하면 직판·표준·목록가의 가격만 선택한다. */
  readonly market?: PriceMarketInput
  readonly conversionRates?: readonly {
    readonly revisionId: string
    readonly currency: string
    readonly perUsd: Decimal
  }[]
}
export type PriceResolutionCode =
  | 'PRICE_MISSING'
  | 'PRICE_AMBIGUOUS'
  | 'PRICE_CONDITION_UNSUPPORTED'
  | 'PRICE_EFFECTIVE_DATE_UNKNOWN'
  | 'FX_REQUIRED'
export type PriceResolution =
  | {
      readonly status: 'resolved'
      readonly price: PriceRevision
      readonly unitQuantity: string
      readonly rateUsd: Decimal
      readonly upfrontUsd?: Decimal
      readonly usedPublicFallback: boolean
    }
  | {
      readonly status: 'incomplete'
      readonly code: PriceResolutionCode
      readonly candidateIds: readonly string[]
    }

/** 발행한 후보와 평가 조건을 고정한다. 요청당 컨텍스트·캐시·배치는 실제 사용량마다 적용한다. */
export interface PriceSelection {
  readonly query: Omit<PriceQuery, 'dimension' | 'contextTokens' | 'cacheTtlSeconds' | 'batch'>
  readonly revisions: readonly PriceRevision[]
}

export function priceSelectionOf(selection: PriceSelection): PriceSelection {
  validateQuery({ ...selection.query, dimension: 'input_token' })
  if (new Set(selection.revisions.map(({ id }) => id)).size !== selection.revisions.length)
    throw new PlatformDomainError(
      'VALIDATION_FAILED',
      '고정 가격 선택에 같은 개정 ID를 두 번 포함할 수 없다.',
    )
  const { conversionRates } = selection.query
  return Object.freeze({
    query: Object.freeze({
      ...selection.query,
      scope: Object.freeze({ ...selection.query.scope }),
      ...(conversionRates === undefined
        ? {}
        : {
            conversionRates: Object.freeze(
              conversionRates.map((rate) => {
                requirePositive(rate.perUsd, 'conversionRate')
                return Object.freeze({ ...rate })
              }),
            ),
          }),
    }),
    revisions: Object.freeze(selection.revisions.map(priceRevisionOf)),
  })
}

/** 한 대안의 고정 선택에 다른 대안의 조회나 후보를 섞을 수 없다. */
export function validatePriceSelectionOwner(
  selection: PriceSelection,
  optionId: string,
  modelId?: string,
): void {
  if (
    selection.query.optionId !== optionId ||
    selection.revisions.some((price) => price.optionId !== optionId) ||
    (modelId !== undefined &&
      (selection.query.modelId !== modelId ||
        selection.revisions.some((price) => price.modelId !== modelId)))
  )
    throw new PlatformDomainError(
      'VALIDATION_FAILED',
      '가격 선택의 모델 또는 원본 소유자가 대안의 참조와 다르다.',
    )
}

function incomplete(
  code: PriceResolutionCode,
  candidates: readonly PriceRevision[],
): Extract<PriceResolution, { readonly status: 'incomplete' }> {
  return Object.freeze({
    status: 'incomplete',
    code,
    candidateIds: Object.freeze(candidates.map(({ id }) => id)),
  })
}

/** 조직 계약의 미확인 조건과 충돌을 보존하고, 명시한 정책에 따라 누락 가격만 공개 가격으로 대체한다. */
export function resolvePrice(
  query: PriceQuery,
  revisions: readonly PriceRevision[],
): PriceResolution {
  const selected = resolvePriceRevision(query, revisions)
  if (selected.status === 'incomplete') return selected
  const normalized = normalizePriceRevision(selected.price, query.conversionRates)
  return normalized.status === 'resolved'
    ? Object.freeze({ ...normalized, usedPublicFallback: selected.usedPublicFallback })
    : normalized
}

export type PriceRevisionSelection =
  | {
      readonly status: 'selected'
      readonly price: PriceRevision
      readonly usedPublicFallback: boolean
    }
  | Extract<PriceResolution, { readonly status: 'incomplete' }>

/** 원통화 계산도 Main과 같은 시장·효력·계약 선택을 사용하고 환율 적용은 별도로 수행합니다. */
export function resolvePriceRevision(
  query: PriceQuery,
  revisions: readonly PriceRevision[],
): PriceRevisionSelection {
  validateQuery(query)
  const matching = revisions.filter(
    (price) =>
      price.modelId === query.modelId &&
      price.optionId === query.optionId &&
      price.provider === query.provider &&
      price.channel === query.channel &&
      price.region === query.region &&
      price.dimension === query.dimension &&
      sameMarket(price.market, query.market),
  )
  const own = matching.filter(
    (price) =>
      price.scope.kind === query.scope.kind &&
      (price.scope.kind === 'public' ||
        (query.scope.kind === 'organization' &&
          price.scope.organizationId === query.scope.organizationId)),
  )
  const selected = selectPrice(query, own, false)
  if (
    query.scope.kind === 'organization' &&
    query.contractPolicy === 'contract_then_public' &&
    selected.status === 'incomplete' &&
    selected.code === 'PRICE_MISSING'
  )
    return selectPrice(
      query,
      matching.filter(({ scope }) => scope.kind === 'public'),
      true,
    )
  return selected
}

function validateQuery(query: PriceQuery): void {
  marketOf(query.market)
  if (!isCatalogDate(query.valuationDate))
    throw new PlatformDomainError('VALIDATION_FAILED', '평가일은 유효한 YYYY-MM-DD 날짜여야 한다.')
  if (query.scope.kind === 'organization') {
    requireText(query.scope.organizationId, 'organizationId')
    if (!['contract_required', 'contract_then_public'].includes(query.contractPolicy ?? ''))
      throw new PlatformDomainError('VALIDATION_FAILED', '계약 누락 정책을 명시해야 한다.')
  } else if (query.scope.kind !== 'public')
    throw new PlatformDomainError('VALIDATION_FAILED', '가격 조회의 범위를 확인해야 한다.')
  for (const [value, minimum] of [
    [query.contextTokens, 0],
    [query.cacheTtlSeconds, 1],
    [query.commitmentMonths, 1],
    [query.gpusPerUnit, 1],
  ] as const)
    if (value !== undefined && (!Number.isSafeInteger(value) || value < minimum))
      throw new PlatformDomainError('VALIDATION_FAILED', '평가 조건의 수량은 유효한 정수여야 한다.')
  if (query.batch !== undefined && typeof query.batch !== 'boolean')
    throw new PlatformDomainError('VALIDATION_FAILED', '배치 조건은 불리언 값이어야 한다.')
  if (
    query.billingPeriod !== undefined &&
    !['hour', 'month', 'year', 'one_time'].includes(query.billingPeriod)
  )
    throw new PlatformDomainError('VALIDATION_FAILED', '결제 주기를 확인해야 한다.')
}

function conditionMatch(
  query: PriceQuery,
  conditions: PriceConditions,
): 'matches' | 'excluded' | 'unsupported' {
  if ((conditions.batch ?? false) !== (query.batch ?? false)) return 'excluded'
  let unsupported = conditions.utcWindows !== undefined
  for (const key of [
    'cacheTtlSeconds',
    'commitmentMonths',
    'billingPeriod',
    'gpusPerUnit',
  ] as const) {
    if (conditions[key] === undefined) continue
    if (query[key] === undefined) unsupported = true
    else if (query[key] !== conditions[key]) return 'excluded'
  }
  const range = conditions.contextTokens
  if (range !== undefined) {
    if (query.contextTokens === undefined) unsupported = true
    else if (
      query.contextTokens < range.from ||
      (range.until !== null && query.contextTokens >= range.until)
    )
      return 'excluded'
  }
  return unsupported ? 'unsupported' : 'matches'
}

function selectPrice(
  query: PriceQuery,
  candidates: readonly PriceRevision[],
  usedPublicFallback: boolean,
): PriceRevisionSelection {
  const eligible = candidates.filter(
    (price) =>
      (price.effectiveFrom === null || price.effectiveFrom <= query.valuationDate) &&
      (price.effectiveUntil === null || query.valuationDate < price.effectiveUntil) &&
      conditionMatch(query, price.conditions) !== 'excluded',
  )
  if (eligible.length === 0) return incomplete('PRICE_MISSING', [])
  if (eligible.some(({ effectiveDateStatus }) => effectiveDateStatus === 'unknown'))
    return incomplete('PRICE_EFFECTIVE_DATE_UNKNOWN', eligible)
  if (eligible.some(({ conditions }) => conditionMatch(query, conditions) === 'unsupported'))
    return incomplete('PRICE_CONDITION_UNSUPPORTED', eligible)
  if (eligible.length !== 1) return incomplete('PRICE_AMBIGUOUS', eligible)
  return Object.freeze({ status: 'selected', price: eligible[0]!, usedPublicFallback })
}

/** 가격 ID를 이미 고정한 목록 검사와 조건 선택이 같은 단위·고정 환율 환산을 사용한다. */
export function normalizePriceRevision(
  price: PriceRevision,
  conversionRates?: PriceQuery['conversionRates'],
): PriceResolution {
  let currencyPerUsd = Decimal.ONE
  if (price.currency !== 'USD') {
    const rates = conversionRates?.filter(
      (rate) =>
        rate.revisionId === price.conversionFxRevisionId && rate.currency === price.currency,
    )
    if (rates?.length !== 1) return incomplete('FX_REQUIRED', [price])
    currencyPerUsd = rates[0]!.perUsd
    requirePositive(currencyPerUsd, 'conversionRate')
  }
  const unitQuantity = ['input_token', 'output_token', 'cache_read', 'cache_write'].includes(
    price.dimension,
  )
    ? '1000000'
    : '1'
  try {
    const nativeRate = pricePerQuantity(price, unitQuantity)
    const rateUsd = nativeRate.dividedBy(currencyPerUsd)
    const nativeUpfront =
      price.conditions.upfrontAmount === undefined
        ? undefined
        : Decimal.parse(price.conditions.upfrontAmount)
    const upfrontUsd = nativeUpfront?.dividedBy(currencyPerUsd)
    if (
      (nativeRate.isPositive() && rateUsd.isZero()) ||
      (nativeUpfront?.isPositive() && upfrontUsd?.isZero())
    )
      return incomplete('PRICE_CONDITION_UNSUPPORTED', [price])
    return Object.freeze({
      status: 'resolved',
      price,
      unitQuantity,
      rateUsd,
      ...(upfrontUsd === undefined ? {} : { upfrontUsd }),
      usedPublicFallback: false,
    })
  } catch (error) {
    if (error instanceof PlatformDomainError && error.code === 'VALIDATION_FAILED')
      return incomplete('PRICE_CONDITION_UNSUPPORTED', [price])
    throw error
  }
}
