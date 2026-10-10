import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import type { Clock } from '@/application/ports/clock'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { EnterpriseUnitOfWork } from '../ports/enterprise-unit-of-work'
import type { EnterpriseCapabilities } from '../capabilities'
import type { EnterprisePublicObservationReader } from '../ports/public-evidence-observation-reader'
import type {
  DecisionWorkspaceDto,
  DecisionWorkspaceGraphDetailDto,
} from '../dtos/decision-workspace'
import { decisionComparisonGraphs } from '../mappers/decision-comparison-graphs'
import { EnterpriseDecisions } from './decisions'

export interface DecisionWorkspaceInput {
  readonly scope: EnterpriseScope
  readonly caseId: string
  readonly evaluationRunId: string
}
export class ReadDecisionWorkspace {
  constructor(
    private readonly deps: {
      readonly unitOfWork: EnterpriseUnitOfWork
      readonly hasher: Hasher
      readonly ids: IdGenerator
      readonly capabilities: EnterpriseCapabilities
      readonly publicObservations?: EnterprisePublicObservationReader
    },
  ) {}

  async execute(
    context: RequestContext,
    input: DecisionWorkspaceInput,
    clock: Clock,
  ): Promise<DecisionWorkspaceDto> {
    const decisions = new EnterpriseDecisions(this.deps)
    const record = await decisions.readWorkflowEvaluation(context, input, clock)
    const fixedCase = await decisions.read(context, {
      scope: input.scope,
      caseId: input.caseId,
      revisionId: record.caseRevisionId,
    })
    const current = await this.deps.unitOfWork.readSnapshot(async (tx) => {
      const access = { actor: context.actor, organizationId: input.scope.organizationId }
      await tx.currentAccess.requireReadAccess({ ...access, action: 'enterprise.read' })
      const identity = await tx.cases.getById(input.scope, input.caseId)
      if (!identity) throw new PlatformError('NOT_FOUND')
      let canWrite = true
      try {
        await tx.currentAccess.requireReadAccess({ ...access, action: 'enterprise.write' })
      } catch (error) {
        if (!(error instanceof PlatformError) || error.code !== 'FORBIDDEN') throw error
        canWrite = false
      }
      const target =
        fixedCase.revision.targets.length === 1 ? fixedCase.revision.targets[0] : undefined
      const service =
        target?.type === 'service' ? await tx.services.getById(input.scope, target.serviceId) : null
      return { identity, canWrite, service }
    })
    const checked = await decisions.readWorkflowEvaluation(context, input, clock)
    if (checked.document.fingerprint !== record.document.fingerprint)
      throw new PlatformError('INTEGRITY_VIOLATION')
    const graphs = decisionComparisonGraphs(record)
    const reasons: string[] = []
    if (!current.canWrite) reasons.push('CURRENT_WRITE_PERMISSION_REQUIRED')
    if (!this.deps.capabilities.tca || !this.deps.capabilities.decision_evaluations)
      reasons.push('WRITER_DISABLED')
    if (input.scope.dataMode !== 'demo') reasons.push('AUTOMATIC_DEMO_ONLY')
    if (current.identity.archivedAt !== null) reasons.push('CASE_ARCHIVED')
    if (current.identity.currentRevisionId !== record.caseRevisionId)
      reasons.push('CASE_HEAD_CHANGED')
    const baseline = fixedCase.alternatives.find(
      (row) => row.id === fixedCase.revision.baselineAlternativeRevisionId,
    )
    if (
      baseline?.changeType !== 'status_quo' ||
      fixedCase.revision.targets.length !== 1 ||
      fixedCase.revision.targets[0]?.type !== 'service'
    )
      reasons.push('AUTOMATIC_BASELINE_SCOPE_UNSUPPORTED')
    const target = fixedCase.revision.targets[0]
    if (
      target?.type === 'service' &&
      current.service?.currentRevisionId !== target.serviceRevisionId
    )
      reasons.push('SERVICE_HEAD_CHANGED')
    if (current.service?.archivedAt !== null && current.service !== null)
      reasons.push('SERVICE_ARCHIVED')
    return {
      format: 'ai-cost-dashboard/decision-view',
      version: 1,
      viewKind: 'workspace',
      context: { ...graphs.context, caseId: input.caseId },
      basis: graphs.basis,
      comparisonScope: graphs.comparisonScope,
      syntheticDependency: graphs.syntheticDependency,
      decisionCase: { ...fixedCase, decisionCase: current.identity },
      // 기간·요인·민감도와 정량 품질이 없으므로 평가의 비용 완전성과 별개로 부분 화면입니다.
      availability: 'partial',
      freshness: {
        generatedAt: clock.now(),
        evaluationCreatedAt: record.createdAt,
        currentCaseRevisionId: current.identity.currentRevisionId,
        headChanged: current.identity.currentRevisionId !== record.caseRevisionId,
        dataThrough: null,
        sourceStatus: 'not_checked',
        reasonCodes: ['SOURCE_FRESHNESS_NOT_CONNECTED'],
      },
      summary: {
        baselineAlternativeRevisionId:
          record.document.result.inputManifest.caseInput.baselineAlternativeRevisionId,
        fullTcaRanking: graphs.fullTcaRanking,
        selectionRecommended: false,
      },
      charts: [
        { graphId: 'G01', status: 'not_available', reasonCode: 'GRAPH_NOT_IMPLEMENTED' },
        { graphId: 'G02', status: 'not_available', reasonCode: 'GRAPH_NOT_IMPLEMENTED' },
        ...graphs.graphs.map((payload) => ({
          graphId: payload.graphId,
          status: 'available' as const,
          payload,
        })),
        { graphId: 'G05', status: 'not_available', reasonCode: 'GRAPH_NOT_IMPLEMENTED' },
      ],
      table: graphs.table,
      evidenceNeeds: graphs.table.map((point) => ({
        alternativeRevisionId: point.alternativeRevisionId,
        missingCostFields: point.completeness.missingFields,
        costReasonCode: point.cost.status === 'unknown' ? point.cost.reasonCode : null,
        comparisonDifferences: point.comparability.differences,
        undeterminedRequiredConstraintIds: point.quality.constraintResults
          .filter((item) => item.required && item.status === 'undetermined')
          .map((item) => item.constraintId),
        numericQualityReasonCode: point.quality.numericEvidenceUnavailableReason,
        scenarioRangeReasonCode: point.scenarioRangeUnavailableReason,
      })),
      actions: [
        {
          actionId: 'read_graph_details',
          available: true,
          reasonCodes: [],
          requiresMutationRecheck: false,
        },
        {
          actionId: 'evaluate_automatic',
          available: reasons.length === 0,
          reasonCodes: reasons,
          requiresMutationRecheck: true,
        },
      ],
    }
  }

  async detail(
    context: RequestContext,
    input: DecisionWorkspaceInput & { readonly graphId: string; readonly pointId: string },
    clock: Clock,
  ): Promise<DecisionWorkspaceGraphDetailDto> {
    const workspace = await this.execute(context, input, clock)
    const graph = workspace.charts.find((item) => item.graphId === input.graphId)
    if (!graph || graph.status !== 'available') throw new PlatformError('NOT_FOUND')
    const point = graph.payload.points.find((item) => item.pointId === input.pointId)
    if (!point || point.evaluationRunId !== input.evaluationRunId)
      throw new PlatformError('NOT_FOUND')
    return {
      format: 'ai-cost-dashboard/decision-graph-detail',
      version: 1,
      context: workspace.context,
      basis: workspace.basis,
      comparisonScope: workspace.comparisonScope,
      syntheticDependency: workspace.syntheticDependency,
      graphId: graph.graphId,
      point,
    }
  }
}
