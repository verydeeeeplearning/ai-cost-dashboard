import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { DecisionFactKind } from '@/domain/enterprise/decision-fact'

export interface DecisionFeedStatus {
  readonly sourceId: string
  readonly connectionId: string
  readonly policyVersion: string
  readonly syntheticDependency: true
  readonly availability: 'empty' | 'partial' | 'ready'
  readonly freshness: 'unknown' | 'current' | 'stale'
  readonly collection:
    'not_started' | 'caught_up' | 'backlog' | 'retry_wait' | 'retry_due' | 'blocked'
  readonly generatedAt: string
  readonly dataThrough: string | null
  readonly watermark: string | null
  readonly lastCheckedAt: string | null
  readonly lastSuccessfulCheckAt: string | null
  /** 끝까지 읽었다고 원천이 응답한 요청 경계이며 실제 업무 자료 기준일과 다릅니다. */
  readonly checkedThrough: string | null
  readonly latestReceiptId: string | null
  readonly checkpointGeneration: number
  readonly acceptedTotal: string
  readonly duplicateTotal: string
  readonly rejectedTotal: string
  readonly nextAttemptAt: string | null
  readonly retryAfter: string | null
  readonly lastErrorCode: string | null
  /** 자료군별 도착 이력입니다. 기간·업무별 완전성이나 경제적 유효 개정을 보증하지 않습니다. */
  readonly coverage: readonly {
    readonly kind: DecisionFactKind
    readonly latestEventAt: string | null
    readonly latestObservedAt: string | null
    readonly recordCount: string
    readonly freshness: 'unknown' | 'current' | 'stale'
  }[]
}

export interface DecisionFeedStatusView {
  readonly scope: EnterpriseScope
  readonly generatedAt: string
  readonly customerConnectionsEnabled: false
  readonly sources: readonly DecisionFeedStatus[]
}
