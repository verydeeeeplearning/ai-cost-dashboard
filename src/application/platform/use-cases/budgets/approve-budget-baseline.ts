import type { IdGenerator } from '@/application/ports/id-generator'
import type { ApproveBaselineDto } from '@/application/platform/dtos/budgets'
import type { StoredBudgetBaseline } from '@/application/platform/ports/budget-baselines'
import type {
  ProjectTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import { assertApprovableRun } from '@/domain/platform/budgets/approval'
import {
  normalizeBaselineReason,
  supersedeBaseline,
} from '@/domain/platform/budgets/budget-baseline'
import { requireProject, withProjectTransaction } from '../projects/project-context'
import { requireRun } from '../calculations/calculation-context'
import { baselineDto, snapshotOfRun } from './budget-mappers'

export interface ApproveBaselineRequest {
  readonly runId: string
  readonly reason: string
  readonly expectedCurrentBaselineId: string | null
}
export class ApproveBudgetBaseline {
  constructor(
    private readonly dependencies: {
      readonly unitOfWork: UnitOfWork<ProjectTransactionalPorts>
      readonly ids: IdGenerator
    },
  ) {}
  execute(
    context: RequestContext,
    projectId: string,
    request: ApproveBaselineRequest,
    transaction?: ProjectTransactionalPorts | null,
  ): Promise<ApproveBaselineDto> {
    return withProjectTransaction(
      this.dependencies.unitOfWork,
      transaction,
      context,
      true,
      async (tx) => {
        const project = await requireProject(tx, context, projectId, 'budget.approve', true)
        const current = await tx.baselines.findCurrent(project.organizationId, project.id)
        if ((current?.id ?? null) !== request.expectedCurrentBaselineId)
          throw new PlatformError('BASELINE_CONFLICT', undefined, {
            details: { currentBaselineId: current?.id ?? null },
          })
        const parents = await requireRun(tx, context, request.runId)
        if (parents.project.id !== project.id) throw new PlatformError('NOT_FOUND')
        assertApprovableRun(parents.run)
        const reason = normalizeBaselineReason(request.reason)
        const baseline: StoredBudgetBaseline = {
          id: this.dependencies.ids.next(),
          organizationId: project.organizationId,
          projectId: project.id,
          scenarioId: parents.scenario.id,
          revisionId: parents.revision.id,
          runId: parents.run.id,
          status: 'approved',
          snapshot: snapshotOfRun(parents.run),
          previousBaselineId: current?.id ?? null,
          approvedBy: context.actor.kind === 'user' ? context.actor.userId : '',
          approvedAt: context.now,
          approvalReason: reason,
          supersededBy: null,
          supersededAt: null,
          withdrawnBy: null,
          withdrawnAt: null,
          withdrawalReason: null,
          requestId: context.requestId,
        }
        const superseded = current
          ? {
              ...supersedeBaseline(current, baseline.id, context.now),
              organizationId: current.organizationId,
              requestId: current.requestId,
            }
          : null
        if (superseded && !(await tx.baselines.updateTransition(superseded)))
          throw new PlatformError('BASELINE_CONFLICT', undefined, {
            details: { currentBaselineId: current?.id ?? null },
          })
        await tx.baselines.insert(baseline)
        if (superseded)
          await recordAuditEvent(
            context,
            {
              organizationId: project.organizationId,
              action: 'budget_baseline.superseded',
              targetId: superseded.id,
              beforeRevisionId: superseded.revisionId,
              afterRevisionId: baseline.revisionId,
              reason,
              details: { supersededBy: baseline.id },
            },
            tx.audit,
          )
        await recordAuditEvent(
          context,
          {
            organizationId: project.organizationId,
            action: 'budget_baseline.approved',
            targetId: baseline.id,
            beforeRevisionId: current?.revisionId ?? null,
            afterRevisionId: baseline.revisionId,
            reason,
            details: {
              runId: baseline.runId,
              calculationKey: baseline.snapshot.calculationKey,
              resultHash: baseline.snapshot.resultHash,
              previousBaselineId: baseline.previousBaselineId ?? '',
            },
          },
          tx.audit,
        )
        await tx.projects.update({ ...project, updatedAt: context.now })
        return {
          baseline: await baselineDto(tx, baseline),
          superseded: superseded ? await baselineDto(tx, superseded) : null,
        }
      },
    )
  }
}
