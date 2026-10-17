import { recordAuditEvent } from '@/application/platform/audit-recorder'
import type { ApproveChangeSetRequest, ChangeSetDto } from '@/application/platform/dtos/change-sets'
import { PlatformError } from '@/application/platform/platform-errors'
import type { ChangeSetRecord } from '@/application/platform/ports/change-sets'
import type { CatalogTransactionalPorts } from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { authorize } from '@/domain/platform/access/authorize'
import { assertApprovable, assertExpectedRevision } from '@/domain/platform/publication/change-set'
import {
  changeSetDto,
  isAutoPublishPolicy,
  organizationIdOf,
  publisherOf,
  requireChangeSet,
  requireCurrentRevision,
} from './change-set-support'
import type { ChangeSetDependencies } from './create-change-set'

const MAX_COMMENT_LENGTH = 500

export interface ApproveChangeSetDependencies extends ChangeSetDependencies {
  /** 작성자와 승인자의 분리(D1)를 강제하는지다. 2026-09-29 결정의 기본값은 false다. */
  readonly requireSeparateApprover: boolean
}

/**
 * 발행 권한을 확인한다. 공개 가격은 catalog.publish, 조직 계약은 contract.manage가 필요하다. 공개 초안은 발행 권한이
 * 없는 사용자에게 존재를 알리지 않으므로 404다. 자동 발행 정책은 공개 가격만 승인·발행할 수 있다.
 */
export function requirePublisher(context: RequestContext, header: ChangeSetRecord): void {
  if (isAutoPublishPolicy(context)) {
    if (header.scope.kind === 'public') return
    throw new PlatformError('FORBIDDEN')
  }
  const result = authorize(
    context.actor,
    header.scope.kind === 'public' ? 'catalog.publish' : 'contract.manage',
    header.scope,
  )
  if (result.allowed) return
  if (result.reason === 'unauthenticated') throw new PlatformError('UNAUTHENTICATED')
  if (result.reason === 'not_member' || header.scope.kind === 'public')
    throw new PlatformError('NOT_FOUND')
  throw new PlatformError('FORBIDDEN')
}

/**
 * 변경 세트를 승인한다(UC09). 현재 발행 권한, 검토 중 상태, 승인자가 본 내용·검증 해시, 경고 확인을 확인하고, 승인·
 * 상태·감사를 한 트랜잭션에 저장한다. 같은 승인자가 같은 승인 요청을 다시 보내면 기존 승인을 반환한다.
 */
export class ApproveChangeSet {
  constructor(private readonly dependencies: ApproveChangeSetDependencies) {}

  execute(
    context: RequestContext,
    request: ApproveChangeSetRequest,
    transaction?: CatalogTransactionalPorts | null,
  ): Promise<ChangeSetDto> {
    if (transaction) return this.approve(context, request, transaction)
    return this.dependencies.unitOfWork.run((tx) => this.approve(context, request, tx))
  }

  private async approve(
    context: RequestContext,
    request: ApproveChangeSetRequest,
    tx: CatalogTransactionalPorts,
  ): Promise<ChangeSetDto> {
    const publisher = publisherOf(context)
    const approverId = publisher.kind === 'user' ? publisher.userId : null
    const approverSource = publisher.kind === 'system' ? publisher.source : null
    const header = await requireChangeSet(tx, context, request.changeSetId, true)
    requirePublisher(context, header)
    assertExpectedRevision(header.currentRevisionId, request.expectedRevisionId)
    const revision = await requireCurrentRevision(tx, header)
    const comment = request.comment?.trim() || null
    if (comment !== null && comment.length > MAX_COMMENT_LENGTH)
      throw new PlatformError('VALIDATION_FAILED', undefined, {
        fieldErrors: [
          {
            path: 'comment',
            code: 'COMMENT_TOO_LONG',
            message: `의견은 ${MAX_COMMENT_LENGTH}자 이하로 입력한다.`,
          },
        ],
      })

    const existing = await tx.changeSets.findApproval(revision.id)
    if (
      header.status === 'approved' &&
      existing !== null &&
      existing.approverId === approverId &&
      existing.approverSource === approverSource &&
      existing.contentHash === request.contentHash &&
      existing.validationHash === request.validationHash
    )
      return changeSetDto(header, revision, true, existing)

    const validation = revision.validation
    assertApprovable({
      status: header.status,
      revision: {
        contentHash: revision.contentHash,
        validationHash: revision.validationHash,
        blockingCount: validation?.blockingCount ?? 0,
        warnings: (validation?.issues ?? []).filter((issue) => issue.severity === 'warning'),
      },
      request,
      authorIds: [header.createdBy, revision.createdBy].filter((id): id is string => id !== null),
      approverId: approverId ?? `system:${approverSource}`,
      requireSeparateApprover: this.dependencies.requireSeparateApprover,
    })
    const approval = {
      id: this.dependencies.ids.next(),
      changeSetRevisionId: revision.id,
      scope: header.scope,
      approverId,
      approverSource,
      contentHash: revision.contentHash,
      validationHash: revision.validationHash!,
      acknowledgedWarnings: [...new Set(request.acknowledgedWarnings)].sort(),
      comment,
      createdAt: context.now,
    }
    await tx.changeSets.insertApproval(approval)
    await tx.changeSets.updateHeader(header.id, {
      currentRevisionId: revision.id,
      status: 'approved',
      updatedAt: context.now,
    })
    await recordAuditEvent(
      context,
      {
        organizationId: organizationIdOf(header.scope),
        action: 'catalog.approved',
        targetId: header.id,
        details: {
          revisionNumber: revision.revisionNumber,
          approvalId: approval.id,
          acknowledgedWarnings: approval.acknowledgedWarnings.length,
        },
      },
      tx.audit,
    )
    return changeSetDto(
      { ...header, status: 'approved', updatedAt: context.now },
      revision,
      false,
      approval,
    )
  }
}
