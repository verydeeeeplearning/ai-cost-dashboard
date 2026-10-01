import type { CandidateIssue } from '@/application/platform/ports/ingestion'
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
import {
  DISCOUNT_ACTIVE,
  quantizationOf,
  shiftDecimal,
  utcDateOfSeconds,
} from '../units/source-units'
import { fetchModelList, requireFirstPage, modelRowsOf } from './model-list'

export const DEEPINFRA_MODELS_URL = 'https://api.deepinfra.com/models/list'
export const DEEPINFRA_PARSER_VERSION = 'deepinfra-models/2'

/** 1토큰당 센트를 100만 토큰당 USD로 바꾸는 소수점 이동 자릿수다(× 10^6 ÷ 100). */
const CENTS_PER_TOKEN_TO_USD_PER_MTOK = 4
const DIMENSIONS = [
  ['cents_per_input_token', 'input_token'],
  ['cents_per_output_token', 'output_token'],
] as const
/**
 * 입력 가격에 곱하는 비율 항목이다(예를 들어 캐시 읽기 0.1, 우선 등급 1.5). 비율로 단가를 계산하면 원문에 없는 값을
 * 만들게 되므로, 행을 만들지 않고 제외 사유만 기록한다.
 */
const MULTIPLIERS = [
  'rate_per_input_token_cached',
  'rate_per_input_token_cache_write',
  'rate_per_explicit_cache_write_token',
  'rate_per_service_tier_priority',
  'rate_per_service_tier_flex',
] as const

/**
 * DeepInfra 모델 목록(`/models/list`)의 토큰 가격을 읽는다(2D 7-2). 원문 단가는 1토큰당 센트(지수 표기 JSON 숫자)이므로,
 * 소수점만 옮겨 100만 토큰당 USD로 정확하게 환산한다. 양자화 표기는 시장 차원에 기록하고, 종료일이 지난 모델은
 * 제외하며, 종료 예정 모델은 종료일을 적용 종료일로 기록한다. 적용 시작일은 원문에 없으므로 비워 둔다.
 */
export class DeepInfraConnector implements SourceConnector {
  readonly parserVersion = DEEPINFRA_PARSER_VERSION

  constructor(private readonly http: SourceHttpClient) {}

  async fetchPage(cursor: string | null): Promise<SourcePage> {
    requireFirstPage(cursor, 'DeepInfra')
    const { response, models, listComplete } = await fetchModelList(
      this.http,
      DEEPINFRA_MODELS_URL,
      null,
      'DeepInfra',
    )
    const today = response.observedAt.toISOString().slice(0, 10)
    const entries: SourceEntry[] = []
    const skipped: SkippedSourceItem[] = []
    models.forEach((model: unknown, index) => {
      const location = `[${index}]`
      if (!isRecord(model) || typeof model.model_name !== 'string' || !isRecord(model.pricing)) {
        skipped.push({ location, code: 'SOURCE_ROW_MALFORMED' })
        return
      }
      const pricing = model.pricing
      if (pricing.type !== 'tokens') {
        skipped.push({ location, code: 'PRICE_TYPE_NOT_SUPPORTED' })
        return
      }
      const retiredOn = utcDateOfSeconds(sourceText(model.deprecated))
      if (retiredOn !== null && retiredOn <= today) {
        skipped.push({ location, code: 'MODEL_RETIRED' })
        return
      }
      const rates = DIMENSIONS.map(([key]) =>
        shiftDecimal(sourceText(pricing[key]), CENTS_PER_TOKEN_TO_USD_PER_MTOK),
      )
      if (rates.some((rate) => rate === null)) {
        skipped.push({ location, code: 'SOURCE_ROW_MALFORMED' })
        return
      }
      for (const key of MULTIPLIERS)
        if (pricing[key] !== null && pricing[key] !== undefined)
          skipped.push({
            location: `${location}.pricing.${key}`,
            code: 'RATE_MULTIPLIER_NOT_SUPPORTED',
          })

      const quantization = quantizationOf(model.quantization)
      const issues: readonly CandidateIssue[] =
        pricing.discount === null || pricing.discount === undefined ? [] : [DISCOUNT_ACTIVE]
      const modelId = model.model_name
      entries.push({
        key: modelId,
        location,
        rows: DIMENSIONS.map(([key, dimension], position) => ({
          location: `${location}.pricing.${key}`,
          market: {
            vendorChannel: 'direct' as const,
            ...(quantization === null ? {} : { quantization }),
          },
          ...(issues.length === 0 ? {} : { sourceIssues: issues }),
          values: priceRowValues({
            provider: 'DeepInfra',
            channel: 'deepinfra',
            modelId,
            dimension,
            unitQuantity: '1000000',
            rate: rates[position]!,
            currency: 'USD',
            effectiveUntil: retiredOn ?? '',
            sourceRef: `${DEEPINFRA_MODELS_URL}#${modelId}`,
          }),
        })),
      })
    })
    const modelRows = modelRowsOf(
      models,
      'model_name',
      'DeepInfra',
      'deepinfra',
      DEEPINFRA_MODELS_URL,
    )
    return {
      ...jsonSourcePage(response, entries, skipped),
      modelRows,
      listComplete: listComplete && modelRows.length === models.length,
    }
  }
}
