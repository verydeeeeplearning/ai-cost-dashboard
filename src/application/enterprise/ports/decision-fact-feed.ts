import type { EnterpriseScope } from '@/domain/enterprise/context'
import type {
  DecisionFeedConnection,
  DecisionFeedSource,
  DecisionFactBatch,
} from '../dtos/decision-fact-feed'
import type { DecisionFact } from '@/domain/enterprise/decision-fact'

export interface DecisionFactCodec {
  parse(value: unknown): DecisionFact
}
export interface DecisionFeedRetryDelay {
  wait(milliseconds: number): Promise<void>
}
export class DecisionFeedUnavailableError extends Error {
  constructor(readonly retryAfterMs = 0) {
    super('DECISION_FEED_TEMPORARILY_UNAVAILABLE')
  }
}

/** 등록된 어댑터만 사용합니다. 요청에서 원천 URL·고객 자격 증명을 받지 않습니다. */
export interface DecisionFactFeed {
  readonly adapterKind: 'synthetic' | 'customer'
  describe(scope: EnterpriseScope): Promise<{
    readonly connection: DecisionFeedConnection
    readonly source: DecisionFeedSource
  }>
  readBatch(request: {
    readonly scope: EnterpriseScope
    readonly sourceId: string
    readonly cursor: string | null
    readonly through: string
    readonly limit: number
  }): Promise<DecisionFactBatch>
}
