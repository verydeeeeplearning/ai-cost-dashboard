import type { AggregatorObservation } from '@/application/platform/catalog/cross-check-aggregators'
import type { AggregatorFeed } from '@/application/platform/ports/aggregator-feeds'
import type { SourceHttpClient } from '../http/source-http-client'
import { OPENROUTER_MODELS_URL } from '../openrouter/openrouter-connector'
import { isRecord } from '../source-rows'
import { aggregatorStructureChanged, observationOf } from './aggregator-rows'

/**
 * OpenRouter 모델 목록의 기본 단가를 교차 검증 관측값으로 읽는다(2D 7-4). 모델 ID의 앞부분(예: 'anthropic/')을
 * 공급업체로 기록하므로, 모델 제작사가 직접 판매하는 모델만 1차 값과 비교된다. 단가는 1토큰당 USD이므로 100만
 * 토큰당 USD로 환산하고, 배치·무료 같은 변형(콜론 접미사)과 문맥 구간 가격(overrides)은 기록하지 않는다. OpenRouter
 * 경유 가격 자체는 가격 커넥터(openrouter-models)가 따로 수집한다.
 */
export class OpenRouterModelsFeed implements AggregatorFeed {
  readonly aggregator = 'openrouter'

  constructor(private readonly http: SourceHttpClient) {}

  async fetchObservations(): Promise<readonly AggregatorObservation[]> {
    const { body } = await this.http.getJson(OPENROUTER_MODELS_URL)
    const data = isRecord(body) ? body.data : undefined
    if (!Array.isArray(data)) throw aggregatorStructureChanged('OpenRouter')
    const observations: AggregatorObservation[] = []
    for (const item of data) {
      if (!isRecord(item) || typeof item.id !== 'string' || !isRecord(item.pricing)) continue
      const slash = item.id.indexOf('/')
      if (slash <= 0 || item.id.includes(':')) continue
      for (const [field, dimension] of [
        ['prompt', 'input_token'],
        ['completion', 'output_token'],
      ] as const) {
        const observation = observationOf({
          aggregator: this.aggregator,
          provider: item.id.slice(0, slash),
          model: item.id.slice(slash + 1),
          dimension,
          value: item.pricing[field],
          shift: 6,
        })
        if (observation !== null) observations.push(observation)
      }
    }
    if (observations.length === 0) throw aggregatorStructureChanged('OpenRouter')
    return observations
  }
}
