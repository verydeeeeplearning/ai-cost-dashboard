import type { AggregatorFeed } from '@/application/platform/ports/aggregator-feeds'
import { LiteLlmPricesFeed } from './aggregators/litellm-prices-feed'
import { ModelsDevFeed } from './aggregators/models-dev-feed'
import { OpenRouterModelsFeed } from './aggregators/openrouter-models-feed'
import { ShadeformInstanceTypesFeed } from './aggregators/shadeform-instance-types-feed'
import { SourceHttpClient, type SourceHttpClientOptions } from './http/source-http-client'
import { REGISTERED_CONNECTORS, type SourceGroup } from './registered-source-connectors'
import { sourceEndpointOf } from './source-registry'

/** 출처 그룹별 일일 예약 수집 경로(I6)다. */
export const INGESTION_CRON_PATH = '/api/internal/ingestion/daily'

/**
 * 출처 그룹별 예약 시각(UTC, cron 표기)이다(E3, 2D 7-4). 그룹마다 예약 작업 1개가 300초 함수 1회로 실행한다. 먼저
 * 환율(전 영업일 ECB 기준, 2C 6-1)과 1차 출처(추론 API, GPU 임대)를 수집하고, 다음으로 집계기 교차 검증을, 마지막으로
 * 성능 자료를 확인한다. 시각은 이
 * 목록에서만 바꾸고, vercel.json의 예약 작업은 ingestionCronEntries()와 같아야 한다.
 */
export const INGESTION_GROUP_SCHEDULES: readonly {
  readonly group: SourceGroup
  readonly schedule: string
}[] = Object.freeze([
  { group: 'exchange-rates', schedule: '5 0 * * *' },
  { group: 'inference-api', schedule: '10 0 * * *' },
  { group: 'gpu-rental', schedule: '25 0 * * *' },
  { group: 'aggregators', schedule: '40 0 * * *' },
  { group: 'benchmarks', schedule: '55 0 * * *' },
])

/** vercel.json에 기록할 예약 작업 항목이다. */
export function ingestionCronEntries(): { path: string; schedule: string }[] {
  return INGESTION_GROUP_SCHEDULES.map(({ group, schedule }) => ({
    path: `${INGESTION_CRON_PATH}?group=${group}`,
    schedule,
  }))
}

/** 커넥터 종류의 출처 그룹이다. 등록부에 없는 종류(파일 입력 포함)는 null이다. */
export function sourceGroupOf(connectorType: string): SourceGroup | null {
  return REGISTERED_CONNECTORS.find((entry) => entry.connectorType === connectorType)?.group ?? null
}

/** 교차 검증 집계기의 등록부 키와 생성 함수다. */
const FEEDS: readonly [string, (http: SourceHttpClient) => AggregatorFeed][] = [
  ['openrouter-models', (http) => new OpenRouterModelsFeed(http)],
  ['models-dev-api', (http) => new ModelsDevFeed(http)],
  ['litellm-prices', (http) => new LiteLlmPricesFeed(http)],
  ['shadeform-instance-types', (http) => new ShadeformInstanceTypesFeed(http)],
]

/** 집계기 4곳의 수집 어댑터를 등록부의 요청 범위로 만든다(E5). */
export function createAggregatorFeeds(options: SourceHttpClientOptions = {}): AggregatorFeed[] {
  return FEEDS.map(([key, create]) => {
    const endpoint = sourceEndpointOf(key)
    if (endpoint === null) throw new Error(`등록부에 없는 집계기다: ${key}`)
    return create(new SourceHttpClient(endpoint, options))
  })
}
