import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { EnterpriseUnitOfWork } from '../ports/enterprise-unit-of-work'
import type { EnterpriseCapabilities } from '../capabilities'
import type { DecisionAnalysisStatus } from '../dtos/decision-analysis-status'
import type { EnterpriseDecisions } from './decisions'
import type { DecisionAnalysisJobs } from './run-decision-analysis-job'

export class ReadDecisionAnalysisStatus {
  constructor(
    private readonly deps: {
      readonly unitOfWork: EnterpriseUnitOfWork
      readonly decisions: EnterpriseDecisions
      readonly jobs: DecisionAnalysisJobs
      readonly capabilities: EnterpriseCapabilities
    },
  ) {}
  async execute(
    context: RequestContext,
    input: {
      readonly scope: EnterpriseScope
      readonly caseId: string
      readonly evaluationRunId: string
    },
  ): Promise<DecisionAnalysisStatus> {
    const clock = { now: () => context.now.toISOString() }
    const fixed = await this.deps.decisions.readWorkflowEvaluation(context, input, clock)
    const status = await this.deps.unitOfWork.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess({
        actor: context.actor,
        organizationId: input.scope.organizationId,
        action: 'enterprise.read',
      })
      let writable = this.deps.capabilities.decision_evaluations && input.scope.dataMode === 'demo'
      try {
        await tx.currentAccess.requireReadAccess({
          actor: context.actor,
          organizationId: input.scope.organizationId,
          action: 'enterprise.write',
        })
      } catch (error) {
        if (!(error instanceof PlatformError) || error.code !== 'FORBIDDEN') throw error
        writable = false
      }
      const candidates = await tx.evaluations.listWorkflowByCase(input.scope, input.caseId, 20)
      const comparisonEvaluations: DecisionAnalysisStatus['comparisonEvaluations'][number][] = []
      for (const row of candidates) {
        if (row.id === fixed.id || row.createdAt > fixed.createdAt) continue
        try {
          await this.deps.decisions.readWorkflowEvaluationInSnapshot(
            context,
            { ...input, evaluationRunId: row.id },
            clock,
            tx,
          )
          comparisonEvaluations.push({
            id: row.id,
            createdAt: row.createdAt,
            period: row.document.result.inputManifest.comparisonScope.period,
          })
        } catch (error) {
          if (!(error instanceof PlatformError) || !['FORBIDDEN', 'NOT_FOUND'].includes(error.code))
            throw error
        }
      }
      const costJobId = tx.analysisJobs
        ? await tx.analysisJobs.latest(input.scope, {
            caseId: input.caseId,
            evaluationRunId: fixed.id,
            analysisKind: 'cost_graphs',
          })
        : null
      return { writable, comparisonEvaluations, costJobId }
    })
    // 목록도 원천 권한이 회수된 응답에는 남기지 않습니다.
    await this.deps.unitOfWork.readSnapshot(async (tx) => {
      await this.deps.decisions.readWorkflowEvaluationInSnapshot(context, input, clock, tx)
      for (const option of status.comparisonEvaluations)
        await this.deps.decisions.readWorkflowEvaluationInSnapshot(
          context,
          { ...input, evaluationRunId: option.id },
          clock,
          tx,
        )
    })
    const job = status.costJobId
      ? await this.deps.jobs.read(context, input.scope, status.costJobId)
      : null
    return {
      format: 'ai-cost-dashboard/decision-analysis-status',
      context: { ...input.scope, caseId: input.caseId, evaluationRunId: fixed.id },
      startAvailable: {
        cost_graphs:
          status.writable &&
          fixed.document.result.inputManifest.tcaInputs.some(
            (v) =>
              v.alternativeRevisionId ===
              fixed.document.result.inputManifest.caseInput.baselineAlternativeRevisionId,
          ),
        sensitivity: false,
      },
      comparisonEvaluations: status.comparisonEvaluations,
      jobs: { cost_graphs: job, sensitivity: null },
    }
  }
}
