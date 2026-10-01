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
  isZeroDecimal,
  sameDecimal,
  shiftDecimal,
  UNIT_CHANGED,
} from '../units/source-units'
import { fetchModelList, requireFirstPage, modelRowsOf } from './model-list'

export const NOVITA_MODELS_URL = 'https://api.novita.ai/v3/openai/models'
export const NOVITA_PARSER_VERSION = 'novita-models/2'

const DIMENSIONS: readonly (readonly [string, string])[] = [
  ['prompt', 'input_token'],
  ['completion', 'output_token'],
  ['input_cache_read', 'cache_read'],
  ['input_cache_write', 'cache_write'],
]
const REQUIRED: ReadonlySet<string> = new Set(['prompt', 'completion'])
/** 0.0001 USD 단위 정수를 USD로 바꾸는 소수점 이동 자릿수다. */
const TEN_THOUSANDTHS = -4

type Readable = Readonly<Record<string, unknown>>

/** 문맥 길이 구간이다. 구간이 없는 모델은 빈 값이다. */
interface ContextBand {
  readonly contextFrom: string
  readonly contextUntil: string
  readonly suffix: string
}

/** 가격 항목 1개를 읽는다. 100만 토큰당 USD 문자열과 0.0001 USD 단위 정수가 다르면 단위 변경으로 표시한다. */
function priceOf(
  item: unknown,
): { readonly rate: string; readonly issues: CandidateIssue[] } | null {
  if (!isRecord(item)) return null
  const rate = sourceText(item.price_per_m_decimal)
  if (rate === '' || shiftDecimal(rate, 0) === null) return null
  const issues: CandidateIssue[] = []
  const integer = shiftDecimal(sourceText(item.price_per_m), TEN_THOUSANDTHS)
  if (integer === null || !sameDecimal(integer, rate)) issues.push(UNIT_CHANGED)
  const origin = sourceText(item.origin_price_per_m_decimal)
  if (origin !== '' && !sameDecimal(origin, rate)) issues.push(DISCOUNT_ACTIVE)
  return { rate, issues }
}

/**
 * Novita 모델 목록(`/v3/openai/models`)의 토큰 가격을 읽는다(2D 7-2). 단가는 100만 토큰당 USD 문자열
 * (`price_per_m_decimal`)을 사용하고, 같은 값의 0.0001 USD 단위 정수(`price_per_m`)로 단위를 확인한다. 할인 전
 * 가격(`origin_price_per_m_decimal`)과 다르면 할인 가격으로 경고한다. 문맥 길이 구간 가격은 구간마다 문맥 조건을
 * 기록한다.
 */
export class NovitaConnector implements SourceConnector {
  readonly parserVersion = NOVITA_PARSER_VERSION

  constructor(private readonly http: SourceHttpClient) {}

  async fetchPage(cursor: string | null): Promise<SourcePage> {
    requireFirstPage(cursor, 'Novita')
    const { response, models, listComplete } = await fetchModelList(
      this.http,
      NOVITA_MODELS_URL,
      'data',
      'Novita',
    )
    const entries: SourceEntry[] = []
    const skipped: SkippedSourceItem[] = []
    models.forEach((model: unknown, index) => {
      const location = `data[${index}]`
      if (!isRecord(model) || typeof model.id !== 'string' || !isRecord(model.pricing)) {
        skipped.push({ location, code: 'SOURCE_ROW_MALFORMED' })
        return
      }
      if (model.model_type !== 'chat') {
        skipped.push({ location, code: 'PRICE_TYPE_NOT_SUPPORTED' })
        return
      }
      const tiers = this.tiersOf(model, location)
      if (tiers === null) {
        skipped.push({ location, code: 'SOURCE_ROW_MALFORMED' })
        return
      }
      for (const tier of tiers) {
        const entry = this.entryOf(model.id, tier.pricing, tier.band, tier.location)
        if (entry === null) skipped.push({ location: tier.location, code: 'SOURCE_ROW_MALFORMED' })
        else entries.push(entry)
      }
    })
    const modelRows = modelRowsOf(models, 'id', 'Novita', 'novita', NOVITA_MODELS_URL)
    return {
      ...jsonSourcePage(response, entries, skipped),
      modelRows,
      listComplete: listComplete && modelRows.length === models.length,
    }
  }

  /** 문맥 길이 구간이 있으면 구간별 가격을, 없으면 모델 가격을 반환한다. 구간 형식이 틀리면 null이다. */
  private tiersOf(
    model: Readable,
    location: string,
  ):
    | readonly {
        readonly pricing: Readable
        readonly band: ContextBand
        readonly location: string
      }[]
    | null {
    const configs = model.tiered_billing_configs
    if (model.is_tiered_billing !== true || !Array.isArray(configs) || configs.length === 0)
      return [
        {
          pricing: model.pricing as Readable,
          band: { contextFrom: '', contextUntil: '', suffix: '' },
          location: `${location}.pricing`,
        },
      ]
    const tiers = configs.map((config: unknown, position) => {
      if (!isRecord(config) || !isRecord(config.pricing)) return null
      const from = sourceText(config.min_tokens)
      const until = sourceText(config.max_tokens)
      if (!/^\d{1,9}$/.test(from) || !/^\d{1,9}$/.test(until)) return null
      // 첫 구간은 1토큰부터 시작하므로 시작 조건을 두지 않는다.
      const contextFrom = Number(from) <= 1 ? '' : from
      return {
        pricing: config.pricing,
        band: { contextFrom, contextUntil: until, suffix: `|${contextFrom}-${until}` },
        location: `${location}.tiered_billing_configs[${position}].pricing`,
      }
    })
    return tiers.every((tier) => tier !== null) ? tiers : null
  }

  private entryOf(
    modelId: string,
    pricing: Readable,
    band: ContextBand,
    location: string,
  ): SourceEntry | null {
    const rows: SourceEntry['rows'][number][] = []
    for (const [key, dimension] of DIMENSIONS) {
      const price = priceOf(pricing[key])
      if (price === null) {
        if (REQUIRED.has(key)) return null
        continue
      }
      if (!REQUIRED.has(key) && isZeroDecimal(price.rate)) continue
      rows.push({
        location: `${location}.${key}`,
        market: { vendorChannel: 'direct' },
        ...(price.issues.length === 0 ? {} : { sourceIssues: price.issues }),
        values: priceRowValues({
          provider: 'Novita',
          channel: 'novita',
          modelId,
          dimension,
          unitQuantity: '1000000',
          rate: price.rate,
          currency: 'USD',
          contextFrom: band.contextFrom,
          contextUntil: band.contextUntil,
          sourceRef: `${NOVITA_MODELS_URL}#${modelId}`,
        }),
      })
    }
    return { key: `${modelId}${band.suffix}`, location, rows }
  }
}
