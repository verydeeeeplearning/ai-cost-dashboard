import { recordAuditEvent } from '@/application/platform/audit-recorder'
import type {
  AppendChangeSetRevisionRequest,
  ChangeSetDto,
} from '@/application/platform/dtos/change-sets'
import { PlatformError } from '@/application/platform/platform-errors'
import type { ChangeSetRevisionRecord } from '@/application/platform/ports/change-sets'
import type { CatalogTransactionalPorts } from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { assertExpectedRevision, assertRevisable } from '@/domain/platform/publication/change-set'
import { MAX_PRICE_CHANGES } from '@/domain/platform/publication/price-changes'
import {
  changeSetDto,
  changesHash,
  normalizeChangeInputs,
  organizationIdOf,
  requireChangeSet,
  requireCurrentRevision,
  userIdOf,
} from './change-set-support'
import type { ChangeSetDependencies } from './create-change-set'

/**
 * 변경 세트에 새 개정을 추가한다(UC06). 요청이 기대한 개정이 현재 개정인지 확인하고, 정규 변경 해시가 같으면 새
 * 개정을 만들지 않는다. 내용이 다르면 검증 결과가 없는 초안 개정을 추가하고, 이전 개정·검증·승인은 그대로 둔다.
 */
export class AppendChangeSetRevision {
  constructor(private readonly dependencies: ChangeSetDependencies) {}

  execute(
    context: RequestContext,
    request: AppendChangeSetRevisionRequest,
    transaction?: CatalogTransactionalPorts | null,
  ): Promise<ChangeSetDto> {
    if (transaction) return this.append(context, request, transaction)
    return this.dependencies.unitOfWork.run((tx) => this.append(context, request, tx))
  }

  private async append(
    context: RequestContext,
    request: AppendChangeSetRevisionRequest,
    tx: CatalogTransactionalPorts,
  ): Promise<ChangeSetDto> {
    const userId = userIdOf(context)
    const header = await requireChangeSet(tx, context, request.changeSetId, true)
    assertRevisable(header.status)
    assertExpectedRevision(header.currentRevisionId, request.expectedRevisionId)
    const current = await requireCurrentRevision(tx, header)
    if (request.changes.length === 0 || request.changes.length > MAX_PRICE_CHANGES)
      throw new PlatformError('VALIDATION_FAILED', undefined, {
        fieldErrors: [
          {
            path: 'changes',
            code: 'CHANGE_COUNT',
            message: `변경은 1~${MAX_PRICE_CHANGES}개를 입력한다.`,
          },
        ],
      })
    const { changes, candidateIds } = await normalizeChangeInputs(tx, header.scope, request.changes)
    const hash = await changesHash(changes, this.dependencies.hasher)
    if (hash === current.contentHash) return changeSetDto(header, current, true)

    const revision: ChangeSetRevisionRecord = {
      id: this.dependencies.ids.next(),
      changeSetId: header.id,
      scope: header.scope,
      revisionNumber: current.revisionNumber + 1,
      expectedParentId: current.id,
      changes,
      candidateIds,
      contentHash: hash,
      validation: null,
      validationHash: null,
      impactSummary: null,
      createdBy: userId,
      createdAt: context.now,
    }
    await tx.changeSets.insertRevision(revision)
    await tx.changeSets.updateHeader(header.id, {
      currentRevisionId: revision.id,
      status: 'draft',
      updatedAt: context.now,
    })
    await recordAuditEvent(
      context,
      {
        organizationId: organizationIdOf(header.scope),
        action: 'catalog.change_set_updated',
        targetId: header.id,
        details: {
          revisionNumber: revision.revisionNumber,
          changes: changes.length,
          candidates: candidateIds.length,
        },
      },
      tx.audit,
    )
    return changeSetDto(
      { ...header, currentRevisionId: revision.id, status: 'draft', updatedAt: context.now },
      revision,
    )
  }
}
