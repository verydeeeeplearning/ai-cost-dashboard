import { priceFreshnessOf, type PriceFreshness } from '@/domain/services/price-freshness'
import { Decimal } from '@/domain/value-objects/decimal'
import {
  vendorPriceKeyOf,
  vendorPriceKeyText,
  type PriceKind,
  type PriceMarketInput,
  type ServiceTier,
  type VendorChannel,
} from '@/domain/value-objects/vendor-price-key'

/** 비교에 사용하는 토큰 단가 1개다. 금액은 USD 기준 100만 토큰당 단가다. */
export interface VendorPriceInput {
  readonly priceRevisionId: string
  readonly modelId: string
  readonly provider: string
  readonly region: string | null
  readonly market?: PriceMarketInput
  readonly dimension: 'input_token' | 'output_token'
  readonly ratePerMillionUsd: string
  /** 수집 또는 수동 확인의 조회일이다. 기록이 없으면 null이다. */
  readonly checkedOn: string | null
}

/**
 * 비교 행의 표시 구분이다. list·contract는 공급업체의 목록가·계약가이고, aggregator는 집계기가 표시한 기준 가격,
 * openrouter는 OpenRouter를 거쳐 판매하는 가격이다.
 */
export type VendorPriceLabel = 'list' | 'contract' | 'aggregator' | 'openrouter'

export interface VendorPriceRowDto {
  readonly key: string
  readonly provider: string
  readonly vendorChannel: VendorChannel
  readonly quantization: string | null
  readonly serviceTier: ServiceTier
  readonly priceKind: PriceKind
  readonly region: string | null
  readonly inputPerMillion: string | null
  readonly outputPerMillion: string | null
  /** 입력 3 : 출력 1로 섞은 100만 토큰당 단가다. 입력이나 출력 단가가 없으면 null이다. */
  readonly blendedPerMillion: string | null
  readonly checkedOn: string | null
  readonly freshness: PriceFreshness | null
  readonly label: VendorPriceLabel
  readonly isLowest: boolean
  readonly isCurrent: boolean
  readonly revisionIds: readonly string[]
}

export interface VendorPriceComparisonDto {
  readonly modelId: string
  readonly rows: readonly VendorPriceRowDto[]
  readonly lowestKey: string | null
  readonly currentKey: string | null
}

export interface CompareVendorPricesRequest {
  readonly modelId: string
  readonly prices: readonly VendorPriceInput[]
  /** 현재 계산에 사용한 가격 개정 ID다. 이 개정이 속한 행을 현재 계산 가격으로 표시한다. */
  readonly currentRevisionIds: readonly string[]
  /** 신선도를 판단하는 기준일(YYYY-MM-DD)이다. */
  readonly today: string
}

const INPUT_WEIGHT = Decimal.fromInteger(3)
const WEIGHTS = Decimal.fromInteger(4)

/** 같은 항목의 단가가 여러 개이면 확인일이 늦은 단가를 사용한다. 확인일이 없는 단가는 가장 오래된 것으로 본다. */
function latest(current: VendorPriceInput | undefined, next: VendorPriceInput): VendorPriceInput {
  if (current === undefined) return next
  return (next.checkedOn ?? '') > (current.checkedOn ?? '') ? next : current
}

function labelOf(provider: string, channel: VendorChannel, kind: PriceKind): VendorPriceLabel {
  if (kind === 'aggregator') return 'aggregator'
  if (channel === 'aggregator' && provider.toLowerCase() === 'openrouter') return 'openrouter'
  return kind
}

/**
 * 같은 모델의 공급업체별 가격을 비교한다. 모델, 공급업체, 판매 경로, 양자화, 서비스 등급, 리전, 가격 종류가 모두 같은
 * 단가만 한 행으로 합친다. 최저가는 공급업체 가격 중 혼합 단가가 가장 낮은 행이며, 집계기 기준 가격과 OpenRouter
 * 경유 가격은 최저가 판단에서 제외한다.
 */
export class CompareVendorPrices {
  execute(request: CompareVendorPricesRequest): VendorPriceComparisonDto {
    const groups = new Map<
      string,
      { input?: VendorPriceInput; output?: VendorPriceInput; first: VendorPriceInput }
    >()
    for (const price of request.prices) {
      if (price.modelId !== request.modelId) continue
      const key = vendorPriceKeyText(vendorPriceKeyOf(price))
      const group = groups.get(key) ?? { first: price }
      if (price.dimension === 'input_token') group.input = latest(group.input, price)
      else group.output = latest(group.output, price)
      groups.set(key, group)
    }
    const current = new Set(request.currentRevisionIds)
    const rows = [...groups.entries()].map(([key, group]) => {
      const { region, provider, market } = vendorPriceKeyOf(group.first)
      const used = [group.input, group.output].filter(
        (item): item is VendorPriceInput => item !== undefined,
      )
      const input = group.input && Decimal.parse(group.input.ratePerMillionUsd)
      const output = group.output && Decimal.parse(group.output.ratePerMillionUsd)
      const blended =
        input === undefined || output === undefined
          ? null
          : input.times(INPUT_WEIGHT).plus(output).dividedBy(WEIGHTS)
      const dates = used.flatMap((item) => (item.checkedOn === null ? [] : [item.checkedOn])).sort()
      const checkedOn = dates[0] ?? null
      return {
        blended,
        row: {
          key,
          provider,
          vendorChannel: market.vendorChannel,
          quantization: market.quantization,
          serviceTier: market.serviceTier,
          priceKind: market.priceKind,
          region,
          inputPerMillion: input?.toString() ?? null,
          outputPerMillion: output?.toString() ?? null,
          blendedPerMillion: blended?.toString() ?? null,
          checkedOn,
          freshness: checkedOn === null ? null : priceFreshnessOf(checkedOn, request.today),
          label: labelOf(provider, market.vendorChannel, market.priceKind),
          isLowest: false,
          isCurrent: used.some((item) => current.has(item.priceRevisionId)),
          revisionIds: used.map((item) => item.priceRevisionId),
        } satisfies VendorPriceRowDto,
      }
    })
    rows.sort((left, right) => {
      if (left.blended === null || right.blended === null)
        return (left.blended === null ? 1 : 0) - (right.blended === null ? 1 : 0)
      return left.blended.compare(right.blended)
    })
    const lowest = rows.find(
      ({ blended, row }) =>
        blended !== null && row.label !== 'aggregator' && row.label !== 'openrouter',
    )
    const result = rows.map(({ row }) => ({ ...row, isLowest: row.key === lowest?.row.key }))
    return {
      modelId: request.modelId,
      rows: result,
      lowestKey: lowest?.row.key ?? null,
      currentKey: result.find((row) => row.isCurrent)?.key ?? null,
    }
  }
}
