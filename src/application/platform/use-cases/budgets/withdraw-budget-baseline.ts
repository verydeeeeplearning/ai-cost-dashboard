import type { BaselineDto } from '@/application/platform/dtos/budgets'
import type {
  ProjectTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import { PlatformError } from '@/application/platform/platform-errors'
import { withdrawBaseline } from '@/domain/platform/budgets/budget-baseline'
import { withProjectTransaction } from '../projects/project-context'
import { requireBaseline } from './budget-context'
import { baselineDto } from './budget-mappers'

export class WithdrawBudgetBaseline {
  constructor(private readonly unitOfWork: UnitOfWork<ProjectTransactionalPorts>) {}
  execute(
    context: RequestContext,
    id: string,
    reason: string,
    transaction?: ProjectTransactionalPorts | null,
  ): Promise<BaselineDto> {
    return withProjectTransaction(this.unitOfWork, transaction, context, true, async (tx) => {
      const { baseline, project } = await requireBaseline(tx, context, id, 'budget.withdraw', true)
      const withdrawn = {
        ...withdrawBaseline(
          baseline,
          context.actor.kind === 'user' ? context.actor.userId : '',
          context.now,
          reason,
        ),
        organizationId: baseline.organizationId,
        requestId: baseline.requestId,
      }
      if (!(await tx.baselines.updateTransition(withdrawn)))
        throw new PlatformError('INVALID_BASELINE_TRANSITION')
      await recordAuditEvent(
        context,
        {
          organizationId: baseline.organizationId,
          action: 'budget_baseline.withdrawn',
          targetId: id,
          beforeRevisionId: baseline.revisionId,
          reason: withdrawn.withdrawalReason,
          details: {},
        },
        tx.audit,
      )
      await tx.projects.update({ ...project, updatedAt: context.now })
      return baselineDto(tx, withdrawn)
    })
  }
}
