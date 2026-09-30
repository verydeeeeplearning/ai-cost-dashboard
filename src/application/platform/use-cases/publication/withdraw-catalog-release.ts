import { recordAuditEvent } from '@/application/platform/audit-recorder'
import { PlatformError } from '@/application/platform/platform-errors'
import type { CatalogTransactionalPorts } from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { authorize } from '@/domain/platform/access/authorize'
import type { ReferenceScope } from '@/domain/platform/catalog/price-revision'
import { planWithdrawal } from '@/domain/platform/publication/release-pointer'
import { organizationIdOf, sameScope, userIdOf } from './change-set-support'
import type { ChangeSetDependencies } from './create-change-set'

export interface WithdrawCatalogReleaseRequest {
  readonly scope: ReferenceScope
  readonly releaseId: string
  readonly replacementReleaseId: string
  readonly reason: string
}

export interface WithdrawalResultDto {
  readonly releaseId: string
  readonly replacementReleaseId: string
  readonly currentReleaseId: string | null
  readonly alreadyWithdrawn: boolean
}

const MAX_REASON_LENGTH = 500

/**
 * 발행한 버전을 철회한다(UC12). 같은 범위의 철회하지 않은 다른 버전을 대체 버전으로 지정하고, 철회 대상이 현재
 * 버전이면 현재 포인터를 대체 버전으로 옮긴다. 철회한 버전과 항목은 과거 결과 조회를 위해 그대로 남고, 이미 철회한
 * 버전은 같은 결과를 반환한다. 공개 버전은 catalog.publish, 조직 계약은 contract.manage가 필요하다.
 */
export class WithdrawCatalogRelease {
  constructor(private readonly dependencies: Pick<ChangeSetDependencies, 'unitOfWork' | 'ids'>) {}

  execute(
    context: RequestContext,
    request: WithdrawCatalogReleaseRequest,
    transaction?: CatalogTransactionalPorts | null,
  ): Promise<WithdrawalResultDto> {
    if (transaction) return this.withdraw(context, request, transaction)
    return this.dependencies.unitOfWork.run((tx) => this.withdraw(context, request, tx))
  }

  private async withdraw(
    context: RequestContext,
    request: WithdrawCatalogReleaseRequest,
    tx: CatalogTransactionalPorts,
  ): Promise<WithdrawalResultDto> {
    const userId = userIdOf(context)
    const permission = authorize(
      context.actor,
      request.scope.kind === 'public' ? 'catalog.publish' : 'contract.manage',
      request.scope,
    )
    if (!permission.allowed) {
      if (permission.reason === 'not_member') throw new PlatformError('NOT_FOUND')
      throw new PlatformError(
        permission.reason === 'unauthenticated' ? 'UNAUTHENTICATED' : 'FORBIDDEN',
      )
    }
    const reason = request.reason.trim()
    if (reason.length === 0 || reason.length > MAX_REASON_LENGTH)
      throw new PlatformError('VALIDATION_FAILED', undefined, {
        fieldErrors: [
          {
            path: 'reason',
            code: 'REASON_REQUIRED',
            message: `1~${MAX_REASON_LENGTH}자의 철회 사유를 입력한다.`,
          },
        ],
      })
    const release = await tx.publications.findPublishedRelease(request.releaseId)
    if (release === null || !sameScope(release.scope, request.scope))
      throw new PlatformError('NOT_FOUND')
    const head = await tx.publications.lockHead(request.scope)
    const replacement = await tx.publications.findPublishedRelease(request.replacementReleaseId)
    const replacementExists = replacement !== null && sameScope(replacement.scope, request.scope)
    const plan = planWithdrawal({
      releaseId: release.releaseId,
      replacementReleaseId: request.replacementReleaseId,
      currentHeadReleaseId: head?.currentReleaseId ?? null,
      alreadyWithdrawn: await tx.publications.isWithdrawn(release.releaseId),
      replacementExists,
      replacementWithdrawn:
        replacementExists && (await tx.publications.isWithdrawn(request.replacementReleaseId)),
    })
    if (plan.kind === 'already_withdrawn')
      return {
        releaseId: release.releaseId,
        replacementReleaseId: request.replacementReleaseId,
        currentReleaseId: head?.currentReleaseId ?? null,
        alreadyWithdrawn: true,
      }
    if (plan.moveHead)
      await tx.publications.moveHead(
        request.scope,
        request.replacementReleaseId,
        head,
        userId,
        context.now,
      )
    await tx.publications.insertWithdrawal({
      id: this.dependencies.ids.next(),
      releaseId: release.releaseId,
      scope: request.scope,
      replacementReleaseId: request.replacementReleaseId,
      reason,
      withdrawnBy: userId,
      withdrawnAt: context.now,
      requestId: context.requestId,
    })
    await recordAuditEvent(
      context,
      {
        organizationId: organizationIdOf(request.scope),
        action: 'catalog.withdrawn',
        targetId: release.releaseId,
        details: {
          releaseId: release.releaseId,
          replacementReleaseId: request.replacementReleaseId,
          reason,
          movedHead: plan.moveHead,
        },
      },
      tx.audit,
    )
    return {
      releaseId: release.releaseId,
      replacementReleaseId: request.replacementReleaseId,
      currentReleaseId: plan.moveHead
        ? request.replacementReleaseId
        : (head?.currentReleaseId ?? null),
      alreadyWithdrawn: false,
    }
  }
}
