import type { SourcePipelinePolicy, ReferenceDataKind } from './pipeline-policy'

/** 날짜의 의미를 유지합니다. 재조회 시 발표일·관측 기간·효력일은 바꾸지 않습니다. */
export interface ReferenceDataTimes {
  readonly announcedAt: string | null
  readonly observationStart: string | null
  readonly observationEnd: string | null
  readonly effectiveFrom: string | null
  readonly effectiveUntil: string | null
  readonly collectedAt: string
  readonly verifiedAt: string
  readonly publishedAt: string
}

export interface PublishedDataAsset {
  readonly key: string
  readonly kind: ReferenceDataKind
  readonly revisionId: string
  readonly contentHash: string
  readonly sourceKey: string
  readonly runId: string | null
  readonly validationPolicy: string
  readonly evidenceHashes: readonly string[]
  readonly times: ReferenceDataTimes
  readonly rights: SourcePipelinePolicy['rights']
  readonly content: unknown
}

export interface PublishedDataManifest {
  readonly schemaVersion: 1
  readonly snapshotId: string
  readonly generation: number
  readonly previousSnapshotId: string | null
  readonly createdAt: string
  readonly policyVersion: string
  readonly assets: readonly PublishedDataAsset[]
  readonly contentHash: string
}

export interface PipelineExecution {
  readonly lastCollectionAttempt?: number
  readonly runId: string
  readonly sourceId: string
  readonly stage: 'collection' | 'validation' | 'publication' | 'manifest' | 'complete'
  readonly status: 'pending' | 'running' | 'retry' | 'held' | 'completed'
  readonly consecutiveFailures: number
  readonly reason: string | null
  readonly changeSetId: string | null
  readonly changeSetRevisionId: string | null
  readonly releaseId: string | null
  readonly snapshotId: string | null
  readonly verifiedAt: string | null
  readonly publishedAt: string | null
  readonly updatedAt: string
}
