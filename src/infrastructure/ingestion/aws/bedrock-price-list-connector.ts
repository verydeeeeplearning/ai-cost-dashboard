import {
  SourceConnectorError,
  type SkippedSourceItem,
  type SourceConnector,
  type SourcePage,
} from '@/application/platform/ports/source-connector'
import type { ServiceTier } from '@/domain/value-objects/vendor-price-key'
import type { SourceHttpClient } from '../http/source-http-client'
import {
  isRecord,
  jsonSourcePage,
  priceRowValues,
  sourceText,
  type SourceEntry,
} from '../source-rows'
import { decimalTextOf } from '../units/source-units'

export const BEDROCK_PRICE_LIST_ORIGIN = 'https://pricing.us-east-1.amazonaws.com'
export const BEDROCK_OFFER_PATH = '/offers/v1.0/aws/AmazonBedrock/'
export const BEDROCK_REGION_INDEX_URL = `${BEDROCK_PRICE_LIST_ORIGIN}${BEDROCK_OFFER_PATH}current/region_index.json`
export const BEDROCK_PARSER_VERSION = 'aws-bedrock-price-list/1'
/** Bedrock 가격을 수집하는 리전이다. 리전마다 1페이지이며, 커서는 다음 리전 코드다. */
export const BEDROCK_REGIONS: readonly string[] = Object.freeze(['us-east-1', 'ap-northeast-2'])

const UNITS: Readonly<Record<string, string>> = { '1K tokens': '1000', '1M tokens': '1000000' }
const DIMENSIONS: Readonly<Record<string, string>> = {
  input: 'input_token',
  'text input': 'input_token',
  output: 'output_token',
  'text output': 'output_token',
  'cache read': 'cache_read',
  'prompt cache read input': 'cache_read',
  'cache write': 'cache_write',
  'prompt cache write input': 'cache_write',
}
/**
 * 추론 종류(inferenceType) 표기다. 예를 들어 'Input tokens global priority', 'Cache write tokens 30m'이다. 캐시 유지
 * 시간(30m)은 가격 조건으로 표현할 수 없으므로 행을 만들지 않는다.
 */
const INFERENCE_TYPE =
  /^(prompt cache read input|prompt cache write input|cache read|cache write|text input|text output|input|output) tokens?(?: (\d{1,3}[mh]))?(?: (global))?(?: (standard|priority|flex|batch))?$/
const EXCLUDED_FEATURES = /Provisioned|Customization|Custom Model/

const text = (value: unknown) => (typeof value === 'string' ? value : '')
const structureChanged = (message: string) =>
  new SourceConnectorError('SOURCE_STRUCTURE_CHANGED', message, false)

/**
 * AWS Price List의 Amazon Bedrock 가격 파일을 읽는다(2D 7-2). 리전 색인(`region_index.json`)에서 등록한 리전의 현재
 * 가격 파일 주소를 찾고, 리전마다 1페이지로 읽는다. 단가는 원문 단위(1K 토큰)를 그대로 기록한다. 처리 등급(표준,
 * 우선, 유연)은 서비스 등급으로, 배치는 배치 조건으로 기록하고, 교차 리전(global)과 Mantle 경로는 판매 경로로
 * 구분한다. 캐시 유지 시간 조건, 텍스트 외 토큰, 프로비저닝·미세 조정 가격은 제외한다.
 */
export class BedrockPriceListConnector implements SourceConnector {
  readonly parserVersion = BEDROCK_PARSER_VERSION

  constructor(private readonly http: SourceHttpClient) {}

  async fetchPage(cursor: string | null): Promise<SourcePage> {
    const region = cursor ?? BEDROCK_REGIONS[0]!
    const position = BEDROCK_REGIONS.indexOf(region)
    if (position < 0)
      throw new SourceConnectorError('SOURCE_CURSOR_INVALID', '등록하지 않은 리전 커서다.', false)
    const index = await this.http.getJson(BEDROCK_REGION_INDEX_URL)
    const regions = isRecord(index.body) ? index.body.regions : undefined
    const entry = isRecord(regions) ? regions[region] : undefined
    const path = isRecord(entry) ? text(entry.currentVersionUrl) : ''
    if (!path.startsWith(BEDROCK_OFFER_PATH) || !path.endsWith(`/${region}/index.json`))
      throw structureChanged(`Bedrock 리전 색인에 ${region} 가격 파일 주소가 없다.`)
    const { response, body } = await this.http.getJson(`${BEDROCK_PRICE_LIST_ORIGIN}${path}`)
    const products = isRecord(body) ? body.products : undefined
    const terms = isRecord(body) && isRecord(body.terms) ? body.terms.OnDemand : undefined
    if (!isRecord(products) || !isRecord(terms))
      throw structureChanged('Bedrock 가격 파일에 제품(products)이나 요금(terms.OnDemand)이 없다.')

    const entries: SourceEntry[] = []
    const skipped: SkippedSourceItem[] = []
    for (const [sku, product] of Object.entries(products)) {
      const result = entryOf(sku, product, terms[sku])
      if ('code' in result) skipped.push(result)
      else entries.push(result)
    }
    if (entries.length === 0)
      throw new SourceConnectorError(
        'SOURCE_EMPTY_RESPONSE',
        `Bedrock ${region} 가격 파일에서 토큰 가격을 찾지 못했다.`,
        false,
      )
    return jsonSourcePage(response, entries, skipped, BEDROCK_REGIONS[position + 1] ?? null)
  }
}

function entryOf(sku: string, product: unknown, term: unknown): SourceEntry | SkippedSourceItem {
  const location = `products.${sku}`
  const attributes = isRecord(product) && isRecord(product.attributes) ? product.attributes : null
  if (attributes === null) return { location, code: 'SOURCE_ROW_MALFORMED' }
  const model = text(attributes.model)
  const match = INFERENCE_TYPE.exec(text(attributes.inferenceType).toLowerCase().trim())
  if (model === '' || match === null || EXCLUDED_FEATURES.test(text(attributes.feature)))
    return { location, code: 'PRICE_TYPE_NOT_SUPPORTED' }
  if (match[2] !== undefined) return { location, code: 'CONDITION_NOT_SUPPORTED' }

  const serviceTierText = text(attributes.service_tier)
  // 교차 리전과 배치 표지는 추론 종류, 서비스 등급, 사용 유형(usagetype) 중 한 곳에만 있을 수 있다.
  const usage = text(attributes.usagetype)
  const global =
    match[3] !== undefined ||
    serviceTierText.startsWith('global-') ||
    usage.includes('cross-region-global')
  const tierText = match[4] ?? (serviceTierText.replace(/^global-/, '') || 'standard')
  if (!['standard', 'priority', 'flex', 'batch'].includes(tierText))
    return { location, code: 'SOURCE_METER_UNSUPPORTED' }
  const batch =
    tierText === 'batch' ||
    text(attributes.feature) === 'Batch Inference' ||
    usage.endsWith('-batch')
  const serviceTier: ServiceTier = tierText === 'batch' ? 'standard' : (tierText as ServiceTier)
  const mantle = usage.includes('-mantle-')
  const channel = `bedrock${mantle ? '_mantle' : ''}${global ? '_global' : ''}`

  const offers = isRecord(term) ? Object.values(term) : []
  const offer = offers.length === 1 && isRecord(offers[0]) ? offers[0] : null
  const dimensions =
    offer !== null && isRecord(offer.priceDimensions) ? Object.values(offer.priceDimensions) : []
  const price = dimensions.length === 1 && isRecord(dimensions[0]) ? dimensions[0] : null
  if (offer === null || price === null) return { location, code: 'PRICE_TIER_NOT_SUPPORTED' }
  const unitQuantity = UNITS[text(price.unit)]
  if (unitQuantity === undefined) return { location, code: 'PRICE_UNIT_NOT_SUPPORTED' }
  const rate = decimalTextOf(sourceText(isRecord(price.pricePerUnit) ? price.pricePerUnit.USD : ''))
  if (rate === null) return { location, code: 'SOURCE_ROW_MALFORMED' }

  const dimension = DIMENSIONS[match[1]!]!
  const region = text(attributes.regionCode)
  return {
    key: [channel, model, dimension, serviceTier, batch, region].join('|'),
    location,
    rows: [
      {
        location,
        market: { vendorChannel: 'csp_managed', serviceTier },
        values: priceRowValues({
          provider: 'Amazon Bedrock',
          channel,
          modelId: model,
          region,
          dimension,
          unitQuantity,
          rate,
          currency: 'USD',
          batch: batch ? 'true' : '',
          effectiveFrom: /^\d{4}-\d{2}-\d{2}/.exec(text(offer.effectiveDate))?.[0] ?? '',
          sourceRef: `${BEDROCK_PRICE_LIST_ORIGIN}${BEDROCK_OFFER_PATH}#${sku}`,
        }),
      },
    ],
  }
}
