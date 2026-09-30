import { InvalidArgumentError } from '@/domain/errors/domain-error'

/** 판매 경로다. 직판, 클라우드 관리형(CSP), 집계기 경유를 구분한다. */
export const VENDOR_CHANNELS = ['direct', 'csp_managed', 'aggregator'] as const
/** 같은 모델의 처리 등급이다. 배치 할인 조건(conditions.batch)과 별개로, 별도 SKU로 판매하는 등급을 나타낸다. */
export const SERVICE_TIERS = ['standard', 'batch', 'priority', 'flex'] as const
/** 가격의 성격이다. 공개 목록가, 계약가, 집계기가 표시한 기준가를 구분한다. */
export const PRICE_KINDS = ['list', 'contract', 'aggregator'] as const

export type VendorChannel = (typeof VENDOR_CHANNELS)[number]
export type ServiceTier = (typeof SERVICE_TIERS)[number]
export type PriceKind = (typeof PRICE_KINDS)[number]

/** 공급업체별 가격을 비교할 때 같아야 하는 시장 차원이다. */
export interface PriceMarket {
  readonly vendorChannel: VendorChannel
  /** 양자화 표기다(예: fp8, int4). 모델 공급업체가 원본 정밀도로만 판매하면 null이다. */
  readonly quantization: string | null
  readonly serviceTier: ServiceTier
  readonly priceKind: PriceKind
}

/** 가격 개정에 저장하는 입력 형식이다. 생략한 차원은 기본값(직판, 원본 정밀도, 표준, 목록가)이다. */
export type PriceMarketInput = Partial<PriceMarket>

/** 시장 차원이 없는 기존 가격 개정의 기본 차원이다. */
export const DEFAULT_PRICE_MARKET: PriceMarket = Object.freeze({
  vendorChannel: 'direct',
  quantization: null,
  serviceTier: 'standard',
  priceKind: 'list',
})

const MARKET_FIELDS: readonly string[] = [
  'vendorChannel',
  'quantization',
  'serviceTier',
  'priceKind',
]
const QUANTIZATION = /^[a-z0-9][a-z0-9._-]{0,31}$/

/** 시장 차원 입력을 확인하고, 생략한 차원을 기본값으로 채운다. 알 수 없는 값과 추가 필드는 거부한다. */
export function priceMarketOf(input: PriceMarketInput = {}): PriceMarket {
  if (input === null || typeof input !== 'object' || Array.isArray(input))
    throw new InvalidArgumentError('가격의 시장 차원은 객체여야 한다.')
  for (const key of Object.keys(input))
    if (!MARKET_FIELDS.includes(key))
      throw new InvalidArgumentError(`가격의 시장 차원에 알 수 없는 항목(${key})이 있다.`)
  const market = { ...DEFAULT_PRICE_MARKET, ...input }
  if (!(VENDOR_CHANNELS as readonly string[]).includes(market.vendorChannel))
    throw new InvalidArgumentError('판매 경로는 direct, csp_managed, aggregator 중 하나여야 한다.')
  if (!(SERVICE_TIERS as readonly string[]).includes(market.serviceTier))
    throw new InvalidArgumentError(
      '서비스 등급은 standard, batch, priority, flex 중 하나여야 한다.',
    )
  if (!(PRICE_KINDS as readonly string[]).includes(market.priceKind))
    throw new InvalidArgumentError('가격 종류는 list, contract, aggregator 중 하나여야 한다.')
  if (
    market.quantization !== null &&
    (typeof market.quantization !== 'string' || !QUANTIZATION.test(market.quantization))
  )
    throw new InvalidArgumentError('양자화는 소문자·숫자로 된 32자 이하 표기여야 한다.')
  return Object.freeze(market)
}

/** 공급업체별 가격 비교 키다. 모든 항목이 같을 때만 같은 행으로 합친다. */
export interface VendorPriceKey {
  readonly modelId: string | null
  readonly provider: string
  readonly region: string | null
  readonly market: PriceMarket
}

export function vendorPriceKeyOf(price: {
  readonly modelId: string | null
  readonly provider: string
  readonly region: string | null
  readonly market?: PriceMarketInput
}): VendorPriceKey {
  return Object.freeze({
    modelId: price.modelId,
    provider: price.provider,
    region: price.region,
    market: priceMarketOf(price.market),
  })
}

/** 키의 정규 문자열이다. 필드 순서를 고정하므로, 같은 키는 같은 문자열을 반환한다. */
export function vendorPriceKeyText(key: VendorPriceKey): string {
  return JSON.stringify([
    key.modelId,
    key.provider,
    key.region,
    key.market.vendorChannel,
    key.market.quantization,
    key.market.serviceTier,
    key.market.priceKind,
  ])
}

export function sameVendorPriceKey(left: VendorPriceKey, right: VendorPriceKey): boolean {
  return vendorPriceKeyText(left) === vendorPriceKeyText(right)
}

/** 두 시장 차원 입력이 기본값을 채운 뒤 같은지 확인한다. */
export function sameMarket(left?: PriceMarketInput, right?: PriceMarketInput): boolean {
  const a = priceMarketOf(left)
  const b = priceMarketOf(right)
  return (
    a.vendorChannel === b.vendorChannel &&
    a.quantization === b.quantization &&
    a.serviceTier === b.serviceTier &&
    a.priceKind === b.priceKind
  )
}
