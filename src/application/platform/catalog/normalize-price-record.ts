import {
  isCatalogDate,
  PRICE_DIMENSIONS,
  type PriceConditions,
} from '@/domain/platform/catalog/price-revision'
import { Decimal, MAX_DECIMAL_TEXT_LENGTH } from '@/domain/value-objects/decimal'
import {
  priceMarketOf,
  type PriceMarket,
  type PriceMarketInput,
} from '@/domain/value-objects/vendor-price-key'
import { isCurrencyCode } from '@/domain/value-objects/money'
import type { CandidateIssue, PublishedModelMapping } from '@/application/platform/ports/ingestion'
import { resolveProviderModel } from '@/domain/platform/catalog/model-mapping'
import { PlatformDomainError } from '@/domain/platform/platform-error'
import {
  PRICE_FILE_FIELDS,
  REQUIRED_PRICE_FILE_FIELDS,
  type PriceFileField,
  type RawPriceRow,
  type SourcePriceRow,
} from '@/application/platform/ports/reference-file-parser'

/** 가격 후보의 내용이다. 문제가 없는 값은 정규 형식이고, 문제가 있는 값은 원래 문자열을 그대로 보존한다. */
export interface PriceCandidatePayload {
  readonly providerModelId?: string
  readonly modelRevisionId?: string
  readonly modelAliasId?: string
  readonly modelMappingReleaseId?: string | null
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
  /** 커넥터가 기록한 시장 차원의 원래 입력이다. 입력이 없으면 필드도 없다. */
  readonly market?: PriceMarketInput
}

/** 외부 추론 가격에만 고정 대응을 적용한다. GPU·좌석 상품과 수동 내부 ID 입력은 기존 정규화를 사용한다. */
export const MODEL_PRICE_DIMENSIONS: readonly string[] = [
  'input_token',
  'output_token',
  'cache_read',
  'cache_write',
  'request',
]

export function normalizeMappedPriceRow(
  row: SourcePriceRow,
  sourceId: string,
  mappings: readonly PublishedModelMapping[],
  releaseId: string | null,
): NormalizedPriceCandidate {
  const candidate = normalizePriceRow(row)
  if (!MODEL_PRICE_DIMENSIONS.includes(candidate.payload.dimension)) return candidate
  const providerModelId = candidate.payload.modelId
  const identity = {
    sourceId,
    providerModelId,
    channel: candidate.payload.channel,
    region: candidate.payload.region,
  }
  const matching = mappings.filter(
    (mapping) =>
      mapping.sourceId === identity.sourceId &&
      mapping.providerModelId === identity.providerModelId &&
      mapping.channel === identity.channel &&
      mapping.region === identity.region,
  )
  const original = { providerModelId, modelMappingReleaseId: releaseId }
  try {
    const modelId = resolveProviderModel(identity, matching)
    const mapping = matching[0]!
    return {
      ...candidate,
      payload: {
        ...candidate.payload,
        ...original,
        modelId,
        modelRevisionId: mapping.modelRevisionId,
        modelAliasId: mapping.aliasId,
      },
    }
  } catch (error) {
    if (!(error instanceof PlatformDomainError)) throw error
    return {
      ...candidate,
      payload: { ...candidate.payload, ...original, modelId: '' },
      issues: [...candidate.issues, { code: error.code, severity: 'blocking', field: 'modelId' }],
    }
  }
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
/** 수집 행에만 있는 구조화 필드다. 문제 정렬에서 파일 필드 뒤에 둔다. */
type PriceRowField = PriceFileField | 'gpusPerUnit' | 'upfrontAmount' | 'market'

/**
 * 파일에서 읽은 가격 행을 가격 후보로 정규화한다(UC46). 발행을 막는 문제(blocking)와 검토자가 확인할 경고(warning)를
 * 구분해 기록하고, 문제가 있어도 행을 버리지 않는다. 따라서 검토자는 원래 값과 문제를 함께 비교할 수 있다.
 */
export function normalizePriceRow(row: SourcePriceRow): NormalizedPriceCandidate {
  const values = row.values
  const issues: CandidateIssue[] = []
  const block = (code: string, field: PriceRowField) =>
    issues.push({ code, severity: 'blocking', field })
  const warn = (code: string, field: PriceRowField) =>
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

  const fileConditions = conditionsOf(values, (field) =>
    block('PRICE_CONDITION_UNSUPPORTED', field),
  )
  const gpusPerUnit = row.gpusPerUnit === undefined ? undefined : integerOf(row.gpusPerUnit, 1)
  if (gpusPerUnit === null) block('PRICE_CONDITION_UNSUPPORTED', 'gpusPerUnit')
  const upfront =
    row.upfrontAmount === undefined
      ? undefined
      : decimalOf(row.upfrontAmount, (value) => !value.isNegative())
  if (upfront === null) block('INVALID_DECIMAL', 'upfrontAmount')
  const market = row.market === undefined ? undefined : marketOf(row.market)
  if (market === null) block('PRICE_MARKET_UNSUPPORTED', 'market')
  const conditions: PriceConditions = {
    ...fileConditions,
    ...(gpusPerUnit ? { gpusPerUnit } : {}),
    ...(upfront ? { upfrontAmount: upfront.toString() } : {}),
  }
  if (rate?.isZero() && !upfront) warn('ZERO_PRICE_UNVERIFIED', 'rate')
  if (values.effectiveFrom === '') warn('EFFECTIVE_DATE_UNKNOWN', 'effectiveFrom')
  if (values.sourceRef === '') warn('SOURCE_REF_MISSING', 'sourceRef')
  issues.push(...(row.sourceIssues ?? []))

  const region = values.region === '' ? null : values.region
  return {
    rowNumber: row.rowNumber,
    logicalKey: logicalKeyOf(values, region, conditions, market ?? undefined),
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
      ...(row.market === undefined ? {} : { market: row.market }),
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

/** 해석할 수 없는 시장 차원은 null이다. */
function marketOf(input: PriceMarketInput): PriceMarket | null {
  try {
    return priceMarketOf(input)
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

/**
 * 같은 가격 항목을 구분하는 키다. 채널, 모델, 과금 항목에 리전과 가격 조건을 덧붙이고, 수집 행은 구성 단위의 GPU
 * 수, 선납 여부, 기본값이 아닌 시장 차원을 덧붙인다.
 */
function logicalKeyOf(
  values: RawPriceRow['values'],
  region: string | null,
  conditions: PriceConditions,
  market: PriceMarket | undefined,
): string {
  let key = `${values.channel}:${values.modelId}:${values.dimension}`
  if (region !== null) key += `@${region}`
  if (conditions.batch === true) key += ':batch'
  if (conditions.contextTokens !== undefined)
    key += `:ctx${conditions.contextTokens.from}-${conditions.contextTokens.until ?? ''}`
  if (conditions.commitmentMonths !== undefined) key += `:commit${conditions.commitmentMonths}`
  if (conditions.billingPeriod !== undefined) key += `:${conditions.billingPeriod}`
  if (conditions.gpusPerUnit !== undefined) key += `:gpu${conditions.gpusPerUnit}`
  if (conditions.upfrontAmount !== undefined) key += ':upfront'
  if (market !== undefined) {
    if (market.vendorChannel !== 'direct') key += `:${market.vendorChannel}`
    if (market.quantization !== null) key += `:${market.quantization}`
    if (market.serviceTier !== 'standard') key += `:${market.serviceTier}`
    if (market.priceKind !== 'list') key += `:${market.priceKind}`
  }
  return key.toLowerCase().slice(0, MAX_LOGICAL_KEY_LENGTH)
}

function sortByField(issues: readonly CandidateIssue[]): CandidateIssue[] {
  const order = (issue: CandidateIssue) => {
    if (issue.field === undefined) return -1
    const index = PRICE_FILE_FIELDS.indexOf(issue.field as PriceFileField)
    return index === -1 ? PRICE_FILE_FIELDS.length : index
  }
  return [...issues].sort((left, right) => order(left) - order(right))
}
