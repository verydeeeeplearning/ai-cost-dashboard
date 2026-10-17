import type { ReferenceScope } from '@/domain/platform/catalog/price-revision'

export interface ModelPerformanceHead {
  readonly publicationId: string | null
  readonly generation: number
}

export interface CurrentModelPerformanceHead extends ModelPerformanceHead {
  readonly sourceId: string
  readonly connectorType: string
  readonly snapshotId: string | null
}

export interface ModelPerformancePublication {
  readonly id: string
  readonly snapshotId: string
  readonly scope: ReferenceScope
  readonly sourceId: string
  readonly revisionId: string
  readonly runId: string
  readonly candidateIds: readonly string[]
  readonly review: Readonly<Record<string, unknown>>
  readonly validationHash: string
  readonly reviewedBy: string | null
  readonly publishedBy: string | null
  readonly publishedAt: Date
  readonly payload: Readonly<Record<string, unknown>>
  readonly contentHash: string
  readonly evidenceIds: readonly string[]
  readonly withdrawal: {
    readonly reason: string
    readonly withdrawnBy: string
    readonly withdrawnAt: Date
  } | null
}

/** 성능 전용 저장 경계다. 가격·계약 릴리스의 현재 포인터를 사용하지 않는다. */
export interface ModelPerformancePublicationStore {
  locate(
    snapshotId: string,
  ): Promise<{ readonly publicationId: string; readonly scope: ReferenceScope } | null>
  currentHeads(scope: ReferenceScope): Promise<readonly CurrentModelPerformanceHead[]>
  head(
    scope: ReferenceScope,
    sourceId: string,
    forUpdate?: boolean,
  ): Promise<ModelPerformanceHead | null>
  find(scope: ReferenceScope, publicationId: string): Promise<ModelPerformancePublication | null>
  findSnapshot(
    scope: ReferenceScope,
    sourceId: string,
    snapshotId: string,
  ): Promise<ModelPerformancePublication | null>
  findRevision(scope: ReferenceScope, sourceId: string, contentHash: string): Promise<string | null>
  insert(publication: Omit<ModelPerformancePublication, 'withdrawal'>): Promise<void>
  moveHead(
    scope: ReferenceScope,
    sourceId: string,
    publicationId: string | null,
    expected: ModelPerformanceHead | null,
    actorUserId: string | null,
    now: Date,
  ): Promise<void>
  withdraw(
    scope: ReferenceScope,
    publicationId: string,
    sourceId: string,
    reason: string,
    actorUserId: string,
    now: Date,
  ): Promise<void>
}
