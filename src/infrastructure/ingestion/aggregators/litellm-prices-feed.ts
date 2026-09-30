import type { AggregatorObservation } from '@/application/platform/catalog/cross-check-aggregators'
import type { AggregatorFeed } from '@/application/platform/ports/aggregator-feeds'
import type { SourceHttpClient } from '../http/source-http-client'
import { isRecord } from '../source-rows'
import { aggregatorStructureChanged, observationOf } from './aggregator-rows'

export const LITELLM_PRICES_URL =
  'https://raw.githubusercontent.com/BerriAI/litellm/main/model_prices_and_context_window.json'

/**
 * LiteLLM 가격 파일(MIT)의 모델별 단가를 읽는다(2D 7-4). 단가는 1토큰당 USD이므로 소수점을 6자리 옮겨 100만 토큰당
 * USD로 정확하게 환산한다. 공급업체는 litellm_provider이고, 모델은 항목 키에서 공급업체 접두어를 지운 이름이다.
 * 설명 항목(sample_spec)과 0원 항목은 기록하지 않는다.
 */
export class LiteLlmPricesFeed implements AggregatorFeed {
  readonly aggregator = 'litellm'

  constructor(private readonly http: SourceHttpClient) {}

  async fetchObservations(): Promise<readonly AggregatorObservation[]> {
    const { body } = await this.http.getJson(LITELLM_PRICES_URL)
    if (!isRecord(body) || Array.isArray(body)) throw aggregatorStructureChanged('LiteLLM')
    const observations: AggregatorObservation[] = []
    for (const [key, entry] of Object.entries(body)) {
      if (key === 'sample_spec' || !isRecord(entry)) continue
      const provider = entry.litellm_provider
      if (typeof provider !== 'string' || provider === '') continue
      const model = key.startsWith(`${provider}/`) ? key.slice(provider.length + 1) : key
      for (const [field, dimension] of [
        ['input_cost_per_token', 'input_token'],
        ['output_cost_per_token', 'output_token'],
      ] as const) {
        const observation = observationOf({
          aggregator: this.aggregator,
          provider,
          model,
          dimension,
          value: entry[field],
          shift: 6,
        })
        if (observation !== null) observations.push(observation)
      }
    }
    if (observations.length === 0) throw aggregatorStructureChanged('LiteLLM')
    return observations
  }
}
