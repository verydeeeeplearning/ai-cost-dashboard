import {
  SourceConnectorError,
  type SkippedSourceItem,
  type SourceConnector,
  type SourcePage,
} from '@/application/platform/ports/source-connector'
import type { SourceHttpClient } from '../http/source-http-client'
import {
  isRecord,
  priceRowValues,
  resolveDuplicates,
  sourceText,
  sourceValue,
  type SourceEntry,
} from '../source-rows'

export const OPENROUTER_MODELS_URL = 'https://openrouter.ai/api/v1/models'
export const OPENROUTER_PARSER_VERSION = 'openrouter-models/2'

/** OpenRouter 가격 필드와 과금 항목의 대응이다. 모든 값은 USD 기준 1토큰 또는 1요청의 가격 문자열이다. */
const DIMENSIONS: Readonly<Record<string, string>> = {
  prompt: 'input_token',
  completion: 'output_token',
  input_cache_read: 'cache_read',
  input_cache_write: 'cache_write',
  request: 'request',
}
const REQUIRED = ['prompt', 'completion'] as const
/** 공개 문서에 있지만 계산에 사용하지 않는 과금 항목이다. 값이 있어도 행을 만들지 않는다. */
const NOT_USED: ReadonlySet<string> = new Set([
  'image',
  'web_search',
  'internal_reasoning',
  'audio',
  'input_audio_cache',
  'discount',
])

const isZero = (rate: string) => /^0(\.0+)?$/.test(rate)

/**
 * OpenRouter 모델 목록의 가격을 읽는다(2C 4-2). 가격은 집계기 경유 가격이므로 공급업체는 OpenRouter, 판매 경로는
 * aggregator로 기록하고, 모델 제작사의 직접 API 가격으로 표기하지 않는다. 단위는 원문대로 1토큰(요청은 1요청)이며,
 * 100만 토큰 단위로 환산하지 않는다. 적용일은 원문에 없으므로 비워 두고, 정규화가 경고로 표시한다.
 */
export class OpenRouterConnector implements SourceConnector {
  readonly parserVersion = OPENROUTER_PARSER_VERSION

  constructor(private readonly http: SourceHttpClient) {}

  async fetchPage(cursor: string | null): Promise<SourcePage> {
    if (cursor !== null)
      throw new SourceConnectorError(
        'SOURCE_CURSOR_INVALID',
        'OpenRouter 모델 목록은 한 페이지이므로 커서를 사용하지 않는다.',
        false,
      )
    const { response, body } = await this.http.getJson(OPENROUTER_MODELS_URL)
    const data = isRecord(body) ? body.data : undefined
    if (!Array.isArray(data))
      throw new SourceConnectorError(
        'SOURCE_STRUCTURE_CHANGED',
        'OpenRouter 응답에 모델 목록(data 배열)이 없다.',
        false,
      )
    if (data.length === 0)
      throw new SourceConnectorError(
        'SOURCE_EMPTY_RESPONSE',
        'OpenRouter 모델 목록이 비어 있다.',
        false,
      )

    const entries: SourceEntry[] = []
    const modelRows: NonNullable<SourcePage['modelRows']>[number][] = []
    const skipped: SkippedSourceItem[] = []
    data.forEach((model: unknown, index) => {
      const location = `data[${index}]`
      if (!isRecord(model) || typeof model.id !== 'string' || model.id === '') {
        skipped.push({ location, code: 'SOURCE_ROW_MALFORMED' })
        return
      }
      modelRows.push({
        location,
        providerModelId: model.id,
        channel: 'openrouter',
        region: null,
        payload: {
          name: sourceText(model.name) || null,
          canonicalSlug: sourceText(model.canonical_slug) || null,
          provider: model.id.split('/')[0] ?? null,
          contextWindow: sourceValue(model.context_length),
          maxOutput: isRecord(model.top_provider)
            ? sourceValue(model.top_provider.max_completion_tokens)
            : null,
          listingCreatedAt: sourceText(model.created) || null,
          sourceRef: `${OPENROUTER_MODELS_URL}#${model.id}`,
          listingPurpose: 'discovery',
        },
      })
      if (!isRecord(model.pricing)) {
        skipped.push({ location, code: 'SOURCE_ROW_MALFORMED' })
        return
      }
      const pricing = model.pricing
      if (Object.values(pricing).some((value) => sourceText(value) === '-1')) {
        skipped.push({ location, code: 'VARIABLE_PRICE' })
        return
      }
      const row = (key: string, rate: string) => ({
        location: `${location}.pricing.${key}`,
        market: { vendorChannel: 'aggregator' as const },
        values: priceRowValues({
          provider: 'OpenRouter',
          channel: 'openrouter',
          modelId: model.id as string,
          dimension: DIMENSIONS[key] ?? key,
          unitQuantity: '1',
          rate,
          currency: 'USD',
          sourceRef: `${OPENROUTER_MODELS_URL}#${model.id as string}`,
        }),
      })
      const rows = REQUIRED.map((key) => row(key, sourceText(pricing[key])))
      for (const [key, value] of Object.entries(pricing)) {
        const rate = sourceText(value)
        if ((REQUIRED as readonly string[]).includes(key) || NOT_USED.has(key)) continue
        if (rate === '' || isZero(rate)) continue
        rows.push(row(key, rate))
      }
      entries.push({ key: model.id, location, rows })
    })

    const resolved = resolveDuplicates(entries)
    const total = isRecord(body) ? body.total_count : undefined
    const nextLink = isRecord(body) && isRecord(body.links) ? body.links.next : null
    return {
      listComplete:
        modelRows.length === data.length &&
        (total === undefined || sourceText(total) === String(data.length)) &&
        nextLink == null,
      evidence: {
        sourceUrl: response.evidenceUrl,
        contentType: 'application/json',
        bytes: response.bytes,
        observedAt: response.observedAt,
        metadata: response.metadata,
      },
      rows: resolved.rows,
      modelRows,
      skipped: [...skipped, ...resolved.skipped],
      nextCursor: null,
    }
  }
}
