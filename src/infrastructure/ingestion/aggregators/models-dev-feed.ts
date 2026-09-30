import type { AggregatorObservation } from '@/application/platform/catalog/cross-check-aggregators'
import type { AggregatorFeed } from '@/application/platform/ports/aggregator-feeds'
import type { SourceHttpClient } from '../http/source-http-client'
import { isRecord } from '../source-rows'
import { aggregatorStructureChanged, observationOf } from './aggregator-rows'

export const MODELS_DEV_API_URL = 'https://models.dev/api.json'

/**
 * models.dev `api.json`의 공급업체별 모델 단가를 읽는다(2D 7-4). 단가는 USD 기준 100만 토큰당 가격(cost.input,
 * cost.output)이며, 원문 그대로 기록한다. 문맥 구간(tiers)과 캐시 단가는 교차 검증에 사용하지 않는다.
 */
export class ModelsDevFeed implements AggregatorFeed {
  readonly aggregator = 'models-dev'

  constructor(private readonly http: SourceHttpClient) {}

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
