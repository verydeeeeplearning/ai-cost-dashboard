import type { EnterpriseScope, EnterprisePeriod } from '@/domain/enterprise/context'
import type { DecisionFact, DecisionFactKind } from '@/domain/enterprise/decision-fact'
import type {
  DecisionFactIdentity,
  DecisionFactLineage,
} from '@/domain/enterprise/decision-fact-lineage'
import type { DecisionFactBatch } from '../dtos/decision-fact-feed'

export interface DecisionFeedCheckpoint extends EnterpriseScope {
  readonly sourceId: string
  readonly cursor: string | null
  readonly watermark: string | null
  readonly dataThrough: string | null
  readonly generation: number
  readonly lastBatchId: string | null
  readonly updatedAt: string
  readonly acceptedTotal: string
  readonly duplicateTotal: string
  readonly rejectedTotal: string
}
export interface DecisionFactReceipt extends EnterpriseScope {
  readonly id: string
  readonly sourceId: string
  readonly batchHash: string
  readonly status: 'applied' | 'rejected'
  readonly generation: number
  readonly acceptedCount: number
  readonly duplicateCount: number
  readonly rejectedCount: number
  readonly inputCursor: string | null
  readonly nextCursor: string | null
  readonly watermark: string | null
  readonly dataThrough: string | null
  readonly receivedAt: string
  readonly rejectionCode: string | null
  readonly retryAfter: string | null
  readonly requestedThrough: string | null
  readonly hasMore: boolean
}
export interface CapturedDecisionFact {
  readonly id: string
  readonly fact: DecisionFact
  readonly ingestedAt: string
  /** 원천 보존 상태입니다. 부모의 존재만으로 경제적 최신 개정을 확정하지 않습니다. */
  readonly parentPresent: boolean | null
}
export interface DecisionFactReader {
  listServiceCandidates(
    scope: EnterpriseScope,
    sourceId: string,
    input: {
      readonly serviceKey: string
      readonly period: EnterprisePeriod
      readonly periodBasis?: 'service' | 'cash'
      readonly kinds: readonly DecisionFactKind[]
      readonly limit: number
    },
  ): Promise<readonly DecisionFact[]>
  /** 불변 기록에서 계산한 읽기 전용 결과입니다. 미도착·분기는 임의의 최신 값으로 대체하지 않습니다. */
  readLineage(
    scope: EnterpriseScope,
    sourceId: string,
    key: DecisionFactIdentity,
  ): Promise<DecisionFactLineage | null>
  getCheckpoint(scope: EnterpriseScope, sourceId: string): Promise<DecisionFeedCheckpoint | null>
  getReceipt(
    scope: EnterpriseScope,
    sourceId: string,
    id: string,
  ): Promise<DecisionFactReceipt | null>
  listKindActivity(
    scope: EnterpriseScope,
    sourceId: string,
  ): Promise<
    readonly {
      readonly kind: DecisionFactKind
      readonly latestEventAt: string
      readonly latestObservedAt: string
      readonly recordCount: string
    }[]
  >
  getFact(
    scope: EnterpriseScope,
    sourceId: string,
    key: { readonly sourceRecordKey: string; readonly sourceRevision: string },
  ): Promise<CapturedDecisionFact | null>
  listReceipts(
    scope: EnterpriseScope,
    sourceId: string,
    limit: number,
  ): Promise<readonly DecisionFactReceipt[]>
}
export interface CommitDecisionFactBatch {
  readonly scope: EnterpriseScope
  readonly sourceId: string
  readonly receiptId: string
  readonly batchHash: string
  readonly canonicalPayload: string
  readonly expectedGeneration: number
  readonly batch: DecisionFactBatch
  readonly facts: readonly { readonly id: string; readonly fact: DecisionFact }[]
  readonly receivedAt: string
  readonly actorUserId: string
  readonly rejectionCode: string | null
  readonly retryAfter: string | null
  readonly requestedThrough?: string
}
export interface DecisionFactRepository extends DecisionFactReader {
  /** 호출자의 짧은 writeSnapshot 안에서만 실행합니다. 외부 수집은 포함하지 않습니다. */
  commitBatch(
    input: CommitDecisionFactBatch,
  ): Promise<{ readonly receipt: DecisionFactReceipt; readonly replayed: boolean }>
}
