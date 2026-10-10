import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { EnterpriseUnitOfWork } from '../ports/enterprise-unit-of-work'
import type { EnterpriseCapabilities } from '../capabilities'
import type { DecisionAnalysisStatus } from '../dtos/decision-analysis-status'
import type { EnterpriseDecisions } from './decisions'
import type { DecisionAnalysisJobs } from './run-decision-analysis-job'
import type { HydrateDecisionSensitivity } from './hydrate-decision-sensitivity'

const processingUnavailable = (error: unknown) =>
  error instanceof PlatformError &&
  ['FORBIDDEN', 'VALIDATION_BLOCKED', 'EVIDENCE_ACCESS_REVOKED', 'VALIDATION_REQUIRED'].includes(
    error.code,
  )

export class ReadDecisionAnalysisStatus {
  constructor(
    private readonly deps: {
      readonly unitOfWork: EnterpriseUnitOfWork
      readonly decisions: EnterpriseDecisions
      readonly jobs: DecisionAnalysisJobs
      readonly capabilities: EnterpriseCapabilities
      readonly sensitivity?: HydrateDecisionSensitivity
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
      const sensitivityJobId = tx.analysisJobs
        ? await tx.analysisJobs.latest(input.scope, {
            caseId: input.caseId,
            evaluationRunId: fixed.id,
            analysisKind: 'sensitivity',
          })
        : null
      let canProcessCosts = writable
      if (canProcessCosts) {
        try {
          await this.deps.decisions.readWorkflowEvaluationInSnapshot(
            context,
            input,
            clock,
            tx,
            'process',
          )
        } catch (error) {
          if (!processingUnavailable(error)) throw error
          canProcessCosts = false
        }
      }
      return { writable, canProcessCosts, comparisonEvaluations, costJobId, sensitivityJobId }
    })
    const job = status.costJobId
      ? await this.deps.jobs.read(context, input.scope, status.costJobId)
      : null
    const sensitivityJob = status.sensitivityJobId
      ? await this.deps.jobs.read(context, input.scope, status.sensitivityJobId)
      : null
    const model = this.deps.sensitivity
      ? await this.deps.sensitivity.readFixed(context, input)
      : null
    let canProcessModel = status.writable && model !== null
    if (canProcessModel && this.deps.sensitivity) {
      try {
        await this.deps.sensitivity.readFixed(context, input, 'process')
      } catch (error) {
        if (!processingUnavailable(error)) throw error
        canProcessModel = false
      }
    }
    const demand = model?.policy.parameters.find((parameter) => parameter.id === 'demand')
    const values = demand
      ? [
          ...new Set(
            [demand.values.low, demand.values.base, demand.values.high].filter(
              (value): value is string => value !== null,
            ),
          ),
        ]
      : []
    // 서로 다른 평가·분석을 모은 뒤 포함한 모든 원천을 같은 최신 snapshot에서 확인합니다.
    await this.deps.unitOfWork.readSnapshot(async (tx) => {
      const evaluations = new Set([
        input.evaluationRunId,
        ...status.comparisonEvaluations.map((option) => option.id),
        ...(job?.input.comparisonEvaluationRunId ? [job.input.comparisonEvaluationRunId] : []),
      ])
      for (const evaluationRunId of evaluations)
        await this.deps.decisions.readWorkflowEvaluationInSnapshot(
          context,
          { ...input, evaluationRunId },
          clock,
          tx,
        )
      if (model && this.deps.sensitivity)
        await this.deps.sensitivity.requireFixedAccess(context, model, tx, 'read')
    })
    return {
      format: 'ai-cost-dashboard/decision-analysis-status',
      context: { ...input.scope, caseId: input.caseId, evaluationRunId: fixed.id },
      startAvailable: {
        cost_graphs:
          status.canProcessCosts &&
          fixed.document.result.inputManifest.tcaInputs.some(
            (v) =>
              v.alternativeRevisionId ===
              fixed.document.result.inputManifest.caseInput.baselineAlternativeRevisionId,
          ),
        sensitivity: canProcessModel && values.length > 0,
      },
      sensitivityModel:
        model && values.length
          ? {
              parameters: { axis: 'monthly_demand', values, searchResolution: '1' },
              publicSources: model.publicSources,
              publicConversion: model.publicConversion,
            }
          : null,
      comparisonEvaluations: status.comparisonEvaluations,
      jobs: { cost_graphs: job, sensitivity: sensitivityJob },
    }
  }
}
