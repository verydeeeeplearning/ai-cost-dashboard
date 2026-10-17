import 'server-only'
import { ApplicationError } from '@/application/errors'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { deepFreeze } from '@/application/mappers/deep-freeze'
import type { ModelPerformanceRepository } from '@/application/ports/model-performance-repository'
import type {
  ModelPerformancePublication,
  ModelPerformancePublicationStore,
} from '@/application/platform/ports/model-performance-publications'
import {
  LATEST_MODEL_PERFORMANCE_SNAPSHOT_ID,
  loadBundledModelPerformanceDocument,
} from './bundled-benchmarks'
import { parseModelPerformanceSnapshot } from './json-model-performance-repository'
import type {
  MembershipRepository,
  UserRepository,
} from '@/application/platform/ports/repositories'
import { authorize } from '@/domain/platform/access/authorize'
import { readBundledModelPerformanceProjection } from './bundled-model-performance-projection'

/** 불변 내용과 발행 때 보존한 조회 근거로 JSON 원문을 복원한다. 가변 철회 상태는 별도로 조회한다. */
export function modelPerformanceDocumentOf(publication: ModelPerformancePublication) {
  const source = publication.payload.source,
    metadata = publication.review.sourceMetadata
  if (
    typeof source !== 'object' ||
    source === null ||
    typeof metadata !== 'object' ||
    metadata === null
  )
    throw new ApplicationError('REFERENCE_DATA_INVALID', '성능의 발행 원문과 조회 근거가 없다.')
  const observed = metadata as Record<string, unknown>
  const fixed = source as Record<string, unknown>
  if (
    fixed.sourceId !== publication.sourceId ||
    canonicalJson(fixed.scope) !== canonicalJson(publication.scope)
  )
    throw new ApplicationError('REFERENCE_DATA_INVALID', '성능 원문과 발행 범위가 다르다.')
  return {
    ...publication.payload,
    snapshotId: publication.snapshotId,
    contentHash: publication.contentHash,
    source: { ...source, retrievedAt: observed.retrievedAt, request: observed.request },
  }
}

/** 공개 성능의 서버 reader다. 현재 없음은 유지하고, 최초 공개 Epoch 출처의 현재 포인터를 사용한다. */
export class PublishedModelPerformanceRepository implements ModelPerformanceRepository {
  constructor(
    private readonly publications: ModelPerformancePublicationStore,
    private readonly memberships?: MembershipRepository,
    private readonly users?: UserRepository,
  ) {}

  async currentSnapshotId(): Promise<string | null> {
    const first = (await this.publications.currentHeads({ kind: 'public' })).find(
      (row) => row.connectorType === 'epoch-model-performance',
    )
    if (first === undefined) return LATEST_MODEL_PERFORMANCE_SNAPSHOT_ID
    if (first.snapshotId !== null) await this.getVersionedSnapshot(first.snapshotId)
    return first.snapshotId
  }

  async getSnapshot(
    snapshotId?: string,
    context?: { readonly organizationId: string; readonly actorUserId: string },
  ) {
    const snapshot = await this.getVersionedSnapshot(snapshotId, context)
    if (snapshot.schemaVersion === 3)
      throw new ApplicationError(
        'REFERENCE_DATA_INVALID',
        '형식3은 명시적인 버전별 읽기를 사용해야 합니다.',
      )
    return snapshot
  }

  async getVersionedSnapshot(
    snapshotId?: string,
    context?: { readonly organizationId: string; readonly actorUserId: string },
  ) {
    const id = snapshotId ?? (await this.currentSnapshotId())
    if (id === null)
      throw new ApplicationError(
        'MODEL_PERFORMANCE_SNAPSHOT_NOT_FOUND',
        '현재 발행한 공개 성능이 없다.',
      )
    const found = await this.publications.locate(id)
    if (found !== null) {
      if (found.scope.kind === 'organization') {
        const organizationId = found.scope.organizationId
        const membership =
          context?.organizationId.toLowerCase() === organizationId.toLowerCase()
            ? await this.memberships?.findActive(organizationId, context.actorUserId)
            : null
        const user = context === undefined ? null : await this.users?.findById(context.actorUserId)
        if (
          membership == null ||
          user == null ||
          user.deletedAt !== null ||
          context === undefined ||
          !authorize(
            {
              kind: 'user',
              userId: context.actorUserId,
              verifiedEmail: null,
              memberships: [{ organizationId, roles: membership.roles }],
              platformRoles: [],
            },
            'project.read',
            found.scope,
          ).allowed
        )
          throw new ApplicationError(
            'MODEL_PERFORMANCE_SNAPSHOT_NOT_FOUND',
            '성능 자료가 없거나 현재 권한으로 읽을 수 없다.',
          )
      }
      const publication = await this.publications.find(found.scope, found.publicationId)
      if (publication === null)
        throw new ApplicationError('REFERENCE_DATA_INVALID', '고정한 성능 발행이 없다.')
      const parsed = await parseModelPerformanceSnapshot(
        id,
        modelPerformanceDocumentOf(publication),
      )
      const head = await this.publications.head(found.scope, publication.sourceId)
      if (parsed.schemaVersion === 3)
        return deepFreeze({
          ...parsed,
          source: {
            ...parsed.source,
            current: head?.publicationId === publication.id && publication.withdrawal === null,
            ...(publication.withdrawal === null
              ? {}
              : {
                  withdrawal: {
                    reason: publication.withdrawal.reason,
                    withdrawnAt: publication.withdrawal.withdrawnAt.toISOString(),
                  },
                }),
          },
        })
      return deepFreeze({
        ...parsed,
        source: {
          ...parsed.source,
          current: head?.publicationId === publication.id && publication.withdrawal === null,
          ...(publication.withdrawal === null
            ? {}
            : {
                withdrawal: {
                  reason: publication.withdrawal.reason,
                  withdrawnAt: publication.withdrawal.withdrawnAt.toISOString(),
                },
              }),
        },
      })
    }
    const projection = await readBundledModelPerformanceProjection(id)
    if (projection) return projection.snapshot
    const document = await loadBundledModelPerformanceDocument(id)
    if (document === null)
      throw new ApplicationError('MODEL_PERFORMANCE_SNAPSHOT_NOT_FOUND', '성능 스냅숏이 없다.')
    const parsed = await parseModelPerformanceSnapshot(id, document)
    if (parsed.source.scope?.kind === 'organization')
      throw new ApplicationError(
        'REFERENCE_DATA_INVALID',
        '조직 성능은 공개 번들로 제공할 수 없다.',
      )
    return parsed
  }
}
