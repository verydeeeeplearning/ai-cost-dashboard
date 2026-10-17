import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import type { ChangeSetDto, CreateChangeSetRequest } from '@/application/platform/dtos/change-sets'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  ChangeSetRecord,
  ChangeSetRevisionRecord,
  ContractPolicy,
} from '@/application/platform/ports/change-sets'
import type {
  CatalogTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { MAX_PRICE_CHANGES } from '@/domain/platform/publication/price-changes'
import {
  changeSetDto,
  changesHash,
  normalizeChangeInputs,
  organizationIdOf,
  requireCatalogEditor,
  sameScope,
  userIdOf,
  isAutoPublishPolicy,
} from './change-set-support'

export interface ChangeSetDependencies {
  readonly unitOfWork: UnitOfWork<CatalogTransactionalPorts>
  readonly ids: IdGenerator
  readonly hasher: Hasher
}

const MAX_NOTE_LENGTH = 500

function invalid(path: string, code: string, message: string): PlatformError {
  return new PlatformError('VALIDATION_FAILED', message, {
    fieldErrors: [{ path, code, message }],
  })
}

/**
 * 가격 변경 세트를 만든다(UC05). 편집 범위의 권한, 기반 릴리스의 범위와 철회 여부, 후보의 범위와 상태를 확인하고,
 * 헤더·초안 개정 1·후보 연결·감사 기록을 한 트랜잭션에 저장한다. 조직 계약은 계약 정책과 고정 공개 기반을 기록한다.
 */
export class CreateChangeSet {
  constructor(private readonly dependencies: ChangeSetDependencies) {}

  execute(
    context: RequestContext,
    request: CreateChangeSetRequest,
    transaction?: CatalogTransactionalPorts | null,
  ): Promise<ChangeSetDto> {
    if (transaction) return this.create(context, request, transaction)
    return this.dependencies.unitOfWork.run((tx) => this.create(context, request, tx))
  }

  private async create(
    context: RequestContext,
    request: CreateChangeSetRequest,
    tx: CatalogTransactionalPorts,
  ): Promise<ChangeSetDto> {
    const automatic = isAutoPublishPolicy(context)
    const userId = automatic ? null : userIdOf(context)
    if (automatic) {
      if (
        request.scope.kind !== 'public' ||
        request.changes.some(
          (change) =>
            change.kind !== 'candidate' ||
            change.override !== undefined ||
            change.reason !== undefined,
        )
      )
        throw new PlatformError('FORBIDDEN')
      const candidateIds = request.changes.flatMap((change) =>
        change.kind === 'candidate' ? [change.candidateId] : [],
      )
      const sources = await tx.ingestion.findCandidateSources(candidateIds)
      if (
        sources.length === 0 ||
        sources.some(
          (source) => source.scope.kind !== 'public' || !source.enabled || !source.autoPublish,
        )
      )
        throw new PlatformError('FORBIDDEN')
    } else requireCatalogEditor(context, request.scope)
    const note = request.note?.trim() || null
    if (note !== null && note.length > MAX_NOTE_LENGTH)
      throw invalid('note', 'NOTE_TOO_LONG', `메모는 ${MAX_NOTE_LENGTH}자 이하로 입력한다.`)
    if (request.changes.length === 0 || request.changes.length > MAX_PRICE_CHANGES)
      throw invalid('changes', 'CHANGE_COUNT', `변경은 1~${MAX_PRICE_CHANGES}개를 입력한다.`)
    const base = await this.baseOf(tx, request)
    const { changes, candidateIds } = await normalizeChangeInputs(
      tx,
      request.scope,
      request.changes,
    )

    const header: Omit<ChangeSetRecord, 'currentRevisionId' | 'updatedAt'> = {
      id: this.dependencies.ids.next(),
      scope: request.scope,
      baseReleaseId: request.baseReleaseId,
      ...base,
      status: 'draft',
      note,
      createdBy: userId,
      createdAt: context.now,
    }
    const revision: ChangeSetRevisionRecord = {
      id: this.dependencies.ids.next(),
      changeSetId: header.id,
      scope: request.scope,
      revisionNumber: 1,
      expectedParentId: null,
      changes,
      candidateIds,
      contentHash: await changesHash(changes, this.dependencies.hasher),
      validation: null,
      validationHash: null,
      impactSummary: null,
      createdBy: userId,
      createdAt: context.now,
    }
    await tx.changeSets.insertChangeSet(header)
    await tx.changeSets.insertRevision(revision)
    await tx.changeSets.updateHeader(header.id, {
      currentRevisionId: revision.id,
      status: 'draft',
      updatedAt: context.now,
    })
    await recordAuditEvent(
      context,
      {
        organizationId: organizationIdOf(request.scope),
        action: 'catalog.change_set_created',
        targetId: header.id,
        details: { revisionNumber: 1, changes: changes.length, candidates: candidateIds.length },
      },
      tx.audit,
    )
    return changeSetDto(
      { ...header, currentRevisionId: revision.id, updatedAt: context.now },
      revision,
    )
  }

  /**
   * 기반 릴리스를 확인한다. 공개 변경은 공개 기반만 사용한다. 조직 계약은 공개 기반이면 그 버전을 고정 공개 기반으로
   * 사용하고, 같은 조직 계약이면 그 계약의 공개 기반을 유지하며 계약의 명시적 항목을 이어받는다.
   */
  private async baseOf(
    tx: CatalogTransactionalPorts,
    request: CreateChangeSetRequest,
  ): Promise<{
    readonly basePublicReleaseId: string | null
    readonly inheritedContractReleaseId: string | null
    readonly contractPolicy: ContractPolicy | null
  }> {
    const base = await tx.changeSets.findRelease(request.baseReleaseId)
    if (base === null || base.withdrawn)
      throw invalid(
        'baseReleaseId',
        'BASE_RELEASE_UNAVAILABLE',
        '철회하지 않은 기반 버전을 선택한다.',
      )
    if (request.scope.kind === 'public') {
      if (request.contractPolicy !== undefined || request.inheritContractReleaseId !== undefined)
        throw invalid('contractPolicy', 'CONTRACT_NOT_ALLOWED', '공개 가격에는 계약 정책이 없다.')
      if (base.scope.kind !== 'public')
        throw invalid('baseReleaseId', 'BASE_SCOPE_MISMATCH', '공개 버전을 기반으로 선택한다.')
      return { basePublicReleaseId: null, inheritedContractReleaseId: null, contractPolicy: null }
    }
    if (request.contractPolicy === undefined)
      throw invalid(
        'contractPolicy',
        'CONTRACT_POLICY_REQUIRED',
        '조직 계약의 가격 정책을 선택한다.',
      )
    if (base.scope.kind === 'public') {
      const inherited = request.inheritContractReleaseId ?? null
      if (inherited !== null) {
        const contract = await tx.changeSets.findRelease(inherited)
        if (contract === null || !sameScope(contract.scope, request.scope))
          throw new PlatformError('NOT_FOUND')
        if (contract.withdrawn)
          throw invalid(
            'inheritContractReleaseId',
            'BASE_RELEASE_UNAVAILABLE',
            '철회하지 않은 계약 버전을 선택한다.',
          )
      }
      return {
        basePublicReleaseId: base.releaseId,
        inheritedContractReleaseId: inherited,
        contractPolicy: request.contractPolicy,
      }
    }
    if (!sameScope(base.scope, request.scope)) throw new PlatformError('NOT_FOUND')
    if (
      request.inheritContractReleaseId !== undefined &&
      request.inheritContractReleaseId !== base.releaseId
    )
      throw invalid(
        'inheritContractReleaseId',
        'CONTRACT_BASE_MISMATCH',
        '계약 버전을 기반으로 선택하면 같은 계약을 이어받는다.',
      )
    return {
      basePublicReleaseId: base.basePublicReleaseId,
      inheritedContractReleaseId: base.releaseId,
      contractPolicy: request.contractPolicy,
    }
  }
}
