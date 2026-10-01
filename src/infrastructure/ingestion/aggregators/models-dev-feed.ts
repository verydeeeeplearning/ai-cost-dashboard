import type { AggregatorObservation } from '@/application/platform/catalog/cross-check-aggregators'
import type { AggregatorFeed } from '@/application/platform/ports/aggregator-feeds'
import {
  SourceConnectorError,
  type SourceConnector,
  type SourcePage,
} from '@/application/platform/ports/source-connector'
import type { SourceHttpClient } from '../http/source-http-client'
import { isRecord, sourceText, sourceValue } from '../source-rows'
import { aggregatorStructureChanged, observationOf } from './aggregator-rows'
import { MODELS_DEV_EVIDENCE_URL } from '@/domain/platform/catalog/source-evidence'

export const MODELS_DEV_API_URL = MODELS_DEV_EVIDENCE_URL

/**
 * models.dev `api.json`의 공급업체별 모델 단가를 읽는다(2D 7-4). 단가는 USD 기준 100만 토큰당 가격(cost.input,
 * cost.output)이며, 원문 그대로 기록한다. 문맥 구간(tiers)과 캐시 단가는 교차 검증에 사용하지 않는다.
 */
export class ModelsDevFeed implements AggregatorFeed, SourceConnector {
  readonly aggregator = 'models-dev'
  readonly parserVersion = 'models-dev-models/1'

  constructor(private readonly http: SourceHttpClient) {}

  /** 공급업체별 모델 사양의 검토 후보다. 보완 자료의 단가를 계산 가격 후보로 생성하지 않는다. */
  async fetchPage(cursor: string | null): Promise<SourcePage> {
    if (cursor !== null)
      throw new SourceConnectorError(
        'SOURCE_CURSOR_INVALID',
        'models.dev 목록에는 다음 페이지가 없다.',
        false,
      )
    const { body, response } = await this.http.getJson(MODELS_DEV_API_URL)
    if (!isRecord(body)) throw aggregatorStructureChanged('models.dev')
    const modelRows: NonNullable<SourcePage['modelRows']>[number][] = []
    const skipped: SourcePage['skipped'][number][] = []
    for (const [providerId, provider] of Object.entries(body)) {
      if (!isRecord(provider) || !isRecord(provider.models)) {
        skipped.push({ location: providerId, code: 'SOURCE_ROW_MALFORMED' })
        continue
      }
      for (const [key, model] of Object.entries(provider.models)) {
        const location = `${providerId}.models.${key}`
        if (!isRecord(model)) {
          skipped.push({ location, code: 'SOURCE_ROW_MALFORMED' })
          continue
        }
        const limit = isRecord(model.limit) ? model.limit : {}
        modelRows.push({
          location,
          providerModelId: sourceText(model.id) || key,
          channel: `models-dev:${providerId}`,
          region: null,
          payload: {
            name: sourceText(model.name) || null,
            providerId,
            provider: sourceText(provider.name) || providerId,
            catalogKey: key,
            contextWindow: sourceValue(limit.context),
            maxOutput: sourceValue(limit.output),
            weights:
              typeof model.open_weights === 'boolean'
                ? model.open_weights
                  ? 'open'
                  : 'closed'
                : null,
            releasedAt: sourceValue(model.release_date),
            listingUpdatedAt: sourceText(model.last_updated) || null,
            sourceRef: `${MODELS_DEV_API_URL}#${location}`,
            listingPurpose: 'supplement',
          },
        })
      }
    }
    if (modelRows.length === 0 && skipped.length > 0) throw aggregatorStructureChanged('models.dev')
    if (modelRows.length === 0)
      throw new SourceConnectorError(
        'SOURCE_EMPTY_RESPONSE',
        'models.dev에 모델 목록이 없다.',
        false,
      )
    return {
      listComplete: skipped.length === 0,
      evidence: {
        sourceUrl: response.evidenceUrl,
        bytes: response.bytes,
        observedAt: response.observedAt,
        contentType: 'application/json',
        metadata: response.metadata,
      },
      rows: [],
      modelRows,
      skipped,
      nextCursor: null,
    }
  }

  async fetchObservations(): Promise<readonly AggregatorObservation[]> {
    const { body } = await this.http.getJson(MODELS_DEV_API_URL)
    if (!isRecord(body) || Array.isArray(body)) throw aggregatorStructureChanged('models.dev')
    const observations: AggregatorObservation[] = []
    for (const [providerId, provider] of Object.entries(body)) {
      if (!isRecord(provider) || !isRecord(provider.models)) continue
      for (const [modelId, model] of Object.entries(provider.models)) {
        const cost = isRecord(model) && isRecord(model.cost) ? model.cost : null
        if (cost === null) continue
        for (const [field, dimension] of [
          ['input', 'input_token'],
          ['output', 'output_token'],
        ] as const) {
          const observation = observationOf({
            aggregator: this.aggregator,
            provider: providerId,
            model: modelId,
            dimension,
            value: cost[field],
          })
          if (observation !== null) observations.push(observation)
        }
      }
    }
    if (observations.length === 0) throw aggregatorStructureChanged('models.dev')
    return observations
  }
}
