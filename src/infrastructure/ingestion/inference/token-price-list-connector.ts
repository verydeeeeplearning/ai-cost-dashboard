import type {
  SkippedSourceItem,
  SourceConnector,
  SourcePage,
} from '@/application/platform/ports/source-connector'
import type { SourceHttpClient } from '../http/source-http-client'
import {
  isRecord,
  priceRowValues,
  sourceText,
  type SourceEntry,
  jsonSourcePage,
} from '../source-rows'
import { isZeroDecimal, quantizationOf, shiftDecimal } from '../units/source-units'
import { fetchModelList, requireFirstPage, modelRowsOf } from './model-list'

/** OpenAI 호환 모델 목록에 1토큰당 USD 가격 문자열을 싣는 공급업체다. */
export interface TokenPriceList {
  readonly provider: string
  readonly channel: string
  readonly url: string
  readonly parserVersion: string
}

export const CEREBRAS_MODELS: TokenPriceList = Object.freeze({
  provider: 'Cerebras',
  channel: 'cerebras',
  url: 'https://api.cerebras.ai/public/v1/models',
  parserVersion: 'cerebras-models/2',
})

export const SAMBANOVA_MODELS: TokenPriceList = Object.freeze({
  provider: 'SambaNova',
  channel: 'sambanova',
  url: 'https://api.sambanova.ai/v1/models',
  parserVersion: 'sambanova-models/2',
})

const DIMENSIONS: readonly (readonly [string, string])[] = [
  ['prompt', 'input_token'],
  ['completion', 'output_token'],
  ['input_cache_read', 'cache_read'],
  ['input_cache_write', 'cache_write'],
]
const REQUIRED: ReadonlySet<string> = new Set(['prompt', 'completion'])

/**
 * OpenAI 호환 모델 목록(`data[].pricing`)의 1토큰당 USD 가격 문자열을 읽는다(2D 7-2). Cerebras와 SambaNova가 같은
 * 형식을 사용한다. 단가는 원문 문자열을 그대로 기록하고 100만 토큰 단위로 환산하지 않는다. 0인 선택 항목(캐시)은
 * 무료 여부를 원문에서 확인할 수 없으므로 행을 만들지 않는다.
 */
export class TokenPriceListConnector implements SourceConnector {
  readonly parserVersion: string

  constructor(
    private readonly list: TokenPriceList,
    private readonly http: SourceHttpClient,
  ) {
    this.parserVersion = list.parserVersion
  }

  async fetchPage(cursor: string | null): Promise<SourcePage> {
    const { provider, channel, url } = this.list
    requireFirstPage(cursor, provider)
    const { response, models, listComplete } = await fetchModelList(
      this.http,
      url,
      'data',
      provider,
    )
    const entries: SourceEntry[] = []
    const skipped: SkippedSourceItem[] = []
    models.forEach((model: unknown, index) => {
      const location = `data[${index}]`
      if (!isRecord(model) || typeof model.id !== 'string' || !isRecord(model.pricing)) {
        skipped.push({ location, code: 'SOURCE_ROW_MALFORMED' })
        return
      }
      if (model.deprecated === true) {
        skipped.push({ location, code: 'MODEL_RETIRED' })
        return
      }
      const pricing = model.pricing
      const prices = DIMENSIONS.map(([key, dimension]) => ({
        key,
        dimension,
        rate: sourceText(pricing[key]),
      }))
      if (
        prices.some(
          ({ key, rate }) => REQUIRED.has(key) && (rate === '' || shiftDecimal(rate, 0) === null),
        )
      ) {
        skipped.push({ location, code: 'SOURCE_ROW_MALFORMED' })
        return
      }
      const quantization = quantizationOf(model.quantization)
      const modelId = model.id
      entries.push({
        key: modelId,
        location,
        rows: prices
          .filter(({ key, rate }) => REQUIRED.has(key) || (rate !== '' && !isZeroDecimal(rate)))
          .map(({ key, dimension, rate }) => ({
            location: `${location}.pricing.${key}`,
            market: {
              vendorChannel: 'direct' as const,
              ...(quantization === null ? {} : { quantization }),
            },
            values: priceRowValues({
              provider,
              channel,
              modelId,
              dimension,
              unitQuantity: '1',
              rate,
              currency: 'USD',
              sourceRef: `${url}#${modelId}`,
            }),
          })),
      })
    })
    const modelRows = modelRowsOf(models, 'id', provider, channel, url)
    return {
      ...jsonSourcePage(response, entries, skipped),
      modelRows,
      listComplete: listComplete && modelRows.length === models.length,
    }
  }
}
