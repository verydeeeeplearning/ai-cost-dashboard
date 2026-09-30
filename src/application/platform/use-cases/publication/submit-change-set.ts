import { recordAuditEvent } from '@/application/platform/audit-recorder'
import type { ChangeSetCommand, ChangeSetDto } from '@/application/platform/dtos/change-sets'
import type { CatalogTransactionalPorts } from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { assertExpectedRevision, assertSubmittable } from '@/domain/platform/publication/change-set'
import {
  changeSetDto,
  organizationIdOf,
  requireChangeSet,
  requireCurrentRevision,
} from './change-set-support'
import type { ChangeSetDependencies } from './create-change-set'

/**
 * 변경 세트의 검토를 요청한다(UC08). 현재 개정이 요청한 개정이고, 그 내용으로 검증했으며, 차단 문제가 없고, 검증한
 * 뒤 같은 범위의 현재 릴리스가 바뀌지 않았으면 in_review로 바꾼다.
 */
export class SubmitChangeSet {
  constructor(private readonly dependencies: Pick<ChangeSetDependencies, 'unitOfWork'>) {}

  execute(
    context: RequestContext,
    command: ChangeSetCommand,
    transaction?: CatalogTransactionalPorts | null,
  ): Promise<ChangeSetDto> {
    if (transaction) return this.submit(context, command, transaction)
    return this.dependencies.unitOfWork.run((tx) => this.submit(context, command, tx))
  }

  private async submit(
    context: RequestContext,
    command: ChangeSetCommand,
    tx: CatalogTransactionalPorts,
  ): Promise<ChangeSetDto> {
    const header = await requireChangeSet(tx, context, command.changeSetId, true)
    assertExpectedRevision(header.currentRevisionId, command.expectedRevisionId)
    const revision = await requireCurrentRevision(tx, header)
    assertSubmittable({
      status: header.status,
      revisionContentHash: revision.contentHash,
      validation: revision.validation,
      currentHeadReleaseId: await tx.changeSets.currentReleaseId(header.scope),
    })
    await tx.changeSets.updateHeader(header.id, {
      currentRevisionId: revision.id,
      status: 'in_review',
      updatedAt: context.now,
    })
    await recordAuditEvent(
      context,
      {
        organizationId: organizationIdOf(header.scope),
        action: 'catalog.submitted',
        targetId: header.id,
        details: { revisionNumber: revision.revisionNumber },
      },
      tx.audit,
    )
    return changeSetDto({ ...header, status: 'in_review', updatedAt: context.now }, revision)
  }
}
