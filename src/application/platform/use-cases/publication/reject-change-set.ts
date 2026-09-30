import { recordAuditEvent } from '@/application/platform/audit-recorder'
import type { ChangeSetDto, RejectChangeSetRequest } from '@/application/platform/dtos/change-sets'
import { PlatformError } from '@/application/platform/platform-errors'
import type { CatalogTransactionalPorts } from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { assertExpectedRevision, assertRejectable } from '@/domain/platform/publication/change-set'
import { requirePublisher } from './approve-change-set'
import {
  changeSetDto,
  organizationIdOf,
  requireChangeSet,
  requireCurrentRevision,
} from './change-set-support'
import type { ChangeSetDependencies } from './create-change-set'

const MAX_REASON_LENGTH = 500

/**
 * 변경 세트를 반려한다(UC10). 현재 검토 개정과 사유를 확인하고 rejected로 바꾼다. 과거 승인·검증 기록은 삭제하지
 * 않으며, 이미 반려한 변경 세트는 같은 결과를 반환하고 감사 기록을 다시 남기지 않는다.
 */
export class RejectChangeSet {
  constructor(private readonly dependencies: Pick<ChangeSetDependencies, 'unitOfWork'>) {}

  execute(
    context: RequestContext,
    request: RejectChangeSetRequest,
    transaction?: CatalogTransactionalPorts | null,
  ): Promise<ChangeSetDto> {
    if (transaction) return this.reject(context, request, transaction)
    return this.dependencies.unitOfWork.run((tx) => this.reject(context, request, tx))
  }

  private async reject(
    context: RequestContext,
    request: RejectChangeSetRequest,
    tx: CatalogTransactionalPorts,
  ): Promise<ChangeSetDto> {
    const header = await requireChangeSet(tx, context, request.changeSetId, true)
    requirePublisher(context, header)
    assertExpectedRevision(header.currentRevisionId, request.expectedRevisionId)
    const revision = await requireCurrentRevision(tx, header)
    const reason = request.reason.trim()
    if (reason.length === 0 || reason.length > MAX_REASON_LENGTH)
      throw new PlatformError('VALIDATION_FAILED', undefined, {
        fieldErrors: [
          {
            path: 'reason',
            code: 'REASON_REQUIRED',
            message: `1~${MAX_REASON_LENGTH}자의 반려 사유를 입력한다.`,
          },
        ],
      })
    if (assertRejectable(header.status) === 'already_rejected')
      return changeSetDto(header, revision, true)
    await tx.changeSets.updateHeader(header.id, {
      currentRevisionId: revision.id,
      status: 'rejected',
      updatedAt: context.now,
    })
    await recordAuditEvent(
      context,
      {
        organizationId: organizationIdOf(header.scope),
        action: 'catalog.rejected',
        targetId: header.id,
        details: { revisionNumber: revision.revisionNumber, reason },
      },
      tx.audit,
    )
    return changeSetDto({ ...header, status: 'rejected', updatedAt: context.now }, revision)
  }
}
