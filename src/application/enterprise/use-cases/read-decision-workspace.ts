import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import type { Clock } from '@/application/ports/clock'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { EnterpriseReadPorts, EnterpriseUnitOfWork } from '../ports/enterprise-unit-of-work'
import type { EnterpriseCapabilities } from '../capabilities'
import type { EnterprisePublicObservationReader } from '../ports/public-evidence-observation-reader'
import type {
  DecisionWorkspaceDto,
  DecisionWorkspaceGraphDetailDto,
} from '../dtos/decision-workspace'
import { decisionComparisonGraphs } from '../mappers/decision-comparison-graphs'
import { EnterpriseDecisions } from './decisions'
import { HydrateDecisionServiceQuality } from './hydrate-decision-service-quality'
import { readDecisionModelCostOrigins } from './read-decision-model-cost-preview'
import type { DecisionModelCostProjector } from '../ports/decision-model-cost-projector'

export interface DecisionWorkspaceInput {
  readonly scope: EnterpriseScope
  readonly caseId: string
  readonly evaluationRunId: string
}

async function sourceFreshness(
  tx: EnterpriseReadPorts,
  context: RequestContext,
  scope: EnterpriseScope,
  boundaryIds: readonly string[],
): Promise<
  Pick<
    DecisionWorkspaceDto['freshness'],
    'dataThrough' | 'sourceStatus' | 'sourceCount' | 'hasMore' | 'collectionBasis' | 'reasonCodes'
  >
> {
  const unknown = (reason: string) => ({
    dataThrough: null,
    sourceStatus: 'not_checked' as const,
    sourceCount: null,
    hasMore: null,
    collectionBasis: null,
    reasonCodes: [reason],
  })
  if (!tx.inputSnapshots || !tx.facts || boundaryIds.length === 0)
    return unknown('FIXED_SOURCE_COLLECTION_NOT_AVAILABLE')
  const sourceIds = new Set<string>()
  for (const boundaryId of new Set(boundaryIds)) {
    const snapshot = await tx.inputSnapshots.getByBoundary(scope, boundaryId)
    if (!snapshot) return unknown('FIXED_INPUT_SNAPSHOT_NOT_STORED')
    await tx.currentAccess.requireReadAccess({
      actor: context.actor,
      organizationId: scope.organizationId,
      action: 'enterprise.read',
      references: await tx.inputSnapshots.requiredReferences(snapshot),
    })
    for (const source of snapshot.inputManifest.backlog) sourceIds.add(source.sourceId)
    for (const lineage of snapshot.inputManifest.lineages)
      for (const ref of lineage.revisions) sourceIds.add(ref.sourceId)
    for (const ref of snapshot.inputManifest.dependencies) sourceIds.add(ref.sourceId)
    for (const ref of snapshot.missingDependencies) sourceIds.add(ref.sourceId)
    if (sourceIds.size > 64) return unknown('SOURCE_COLLECTION_SCOPE_LIMIT')
  }
  if (sourceIds.size === 0) return unknown('FIXED_SOURCE_COLLECTION_NOT_AVAILABLE')
  const dates: string[] = []
  let hasMore = false
  for (const sourceId of sourceIds) {
    const checkpoint = await tx.facts.getCheckpoint(scope, sourceId)
    const receipt = checkpoint?.lastBatchId
      ? await tx.facts.getReceipt(scope, sourceId, checkpoint.lastBatchId)
      : null
    if (!checkpoint || !receipt) return unknown('SOURCE_COLLECTION_CHECKPOINT_MISSING')
    if (receipt.status !== 'applied' || receipt.generation !== checkpoint.generation)
      throw new PlatformError('INTEGRITY_VIOLATION')
    if (checkpoint.dataThrough) dates.push(checkpoint.dataThrough)
    hasMore ||= receipt.hasMore
  }
  const dataThrough =
    dates.length === sourceIds.size
      ? dates.reduce((oldest, v) => (Date.parse(v) < Date.parse(oldest) ? v : oldest))
      : null
  return {
    dataThrough,
    sourceStatus: 'reported',
    sourceCount: sourceIds.size,
    hasMore,
    collectionBasis: 'fixed_evaluation_sources_current_checkpoints',
    reasonCodes: [
      'SOURCE_HEALTH_NOT_ASSESSED',
      ...(dataThrough === null ? ['SOURCE_DATA_THROUGH_UNKNOWN'] : []),
      ...(hasMore ? ['SOURCE_BACKLOG_PRESENT'] : []),
    ],
  }
}
export class ReadDecisionWorkspace {
  constructor(
    private readonly deps: {
      readonly unitOfWork: EnterpriseUnitOfWork
      readonly hasher: Hasher
      readonly ids: IdGenerator
      readonly capabilities: EnterpriseCapabilities
      readonly publicObservations?: EnterprisePublicObservationReader
      readonly modelCostProjector?: DecisionModelCostProjector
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
      const collection = await sourceFreshness(
        tx,
        context,
        input.scope,
        record.document.result.inputManifest.tcaInputs.map((v) => v.boundaryRevisionId),
      )
      let qualityBoundaryCount = 0
      if (target?.type === 'service') {
        for (const ref of record.document.result.inputManifest.tcaInputs.filter(
          (value) =>
            value.alternativeRevisionId === fixedCase.revision.baselineAlternativeRevisionId,
        )) {
          const boundary = await tx.costLedgers.getBoundaryRevision(
            input.scope,
            ref.boundaryRevisionId,
          )
          if (!boundary) throw new PlatformError('INTEGRITY_VIOLATION')
          if (
            (boundary.recognitionBasis === 'nominal_cash' ? 'cash' : 'period_cost') ===
            fixedCase.revision.costBasis
          )
            qualityBoundaryCount++
        }
      }
      const modelCostOrigins = this.deps.modelCostProjector
        ? await readDecisionModelCostOrigins(tx, record, this.deps.modelCostProjector)
        : []
      return { identity, canWrite, service, collection, qualityBoundaryCount, modelCostOrigins }
    })
    const checked = await decisions.readWorkflowEvaluation(context, input, clock)
    if (checked.document.fingerprint !== record.document.fingerprint)
      throw new PlatformError('INTEGRITY_VIOLATION')
    const quality =
      current.qualityBoundaryCount === 1
        ? await new HydrateDecisionServiceQuality({
            ...this.deps,
            workflowReader: decisions,
          }).execute(context, input)
        : null
    const graphs = decisionComparisonGraphs(record, quality, current.modelCostOrigins)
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
      // 대안별 품질과 전체 비용이 갖춰지기 전에는 부분 화면으로 유지합니다.
      availability: 'partial',
      freshness: {
        generatedAt: clock.now(),
        evaluationCreatedAt: record.createdAt,
        currentCaseRevisionId: current.identity.currentRevisionId,
        headChanged: current.identity.currentRevisionId !== record.caseRevisionId,
        ...current.collection,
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
      modelCostOrigins: current.modelCostOrigins,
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
