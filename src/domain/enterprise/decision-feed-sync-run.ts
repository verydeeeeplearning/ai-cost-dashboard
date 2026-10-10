import type { EnterpriseScope } from './context'

/** 실제 실행 시각과 합성 자료의 요청 경계 through를 구분합니다. */
export interface DecisionFeedSyncRun extends EnterpriseScope {
  readonly id: string
  readonly commandId: string
  readonly requestedBy: string
  readonly requestHash: string
  readonly through: string
  readonly retryFailed: boolean
  readonly generatorVersion: string
  readonly policyVersion: string
  readonly createdAt: string
  readonly updatedAt: string
  readonly state: 'queued' | 'running' | 'completed' | 'failed'
  readonly attempt: number
  readonly leaseGeneration: number
  readonly leaseOwner: string | null
  readonly leaseUntil: string | null
  readonly finishedAt: string | null
  readonly outcome: 'checked' | 'backlog' | 'source_error' | null
  readonly receiptIds: readonly string[]
  readonly errorCode: 'FEED_SYNC_FAILED' | null
}
