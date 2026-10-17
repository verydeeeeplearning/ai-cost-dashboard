import type { Clock } from '@/application/ports/clock'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { Money } from '@/domain/value-objects/money'
import type { DecisionAnalysisModel } from '@/domain/enterprise/decision-analysis-model'
import type { StoredDecisionWorkflowEvaluation } from '../ports/enterprise-evaluation-repository'
import type { EnterpriseReadPorts, EnterpriseUnitOfWork } from '../ports/enterprise-unit-of-work'
import type { DecisionModelCostProjector } from '../ports/decision-model-cost-projector'
import type {
  DecisionModelCostOrigin,
  DecisionModelCostPreview,
} from '../dtos/decision-model-cost-preview'
import type { EnterpriseCapabilities } from '../capabilities'
import type { EnterpriseDecisions } from './decisions'
import type { HydrateDecisionSensitivity } from './hydrate-decision-sensitivity'
import type { MaterializeDecisionModelCosts } from './materialize-decision-model-costs'
import { enterpriseCostToDto } from '../mappers/alternative'

const amount = (value: Money | null) =>
  value === null ? null : { amount: value.amount.toString(), currency: value.currency }
function laborReference(model: DecisionAnalysisModel, alternativeRevisionId: string) {
  const alternative = model.model.segments
    .flatMap((segment) => segment.alternatives)
    .find((alternative) => alternative.id === alternativeRevisionId)
  const basis = alternative?.laborBasis
  if (alternative?.roleLaborBases)
    return {
      laborReferences: alternative.roleLaborBases.map((basis) => ({
        publisher: basis.source.publisher,
        sourceLocation: basis.source.sourceLocation,
        periodLabel: `${basis.reference.sourcePeriod.start.slice(0, 10)} ~ ${basis.reference.sourcePeriod.end.slice(0, 10)} (종료일 미포함)`,
        roleId: basis.selection.roleId,
        reason: basis.selection.reason,
        employerBurden: 'unknown' as const,
        phases: basis.selection.phases,
      })),
    }
  return basis
    ? {
        laborReference: {
          publisher: basis.source.publisher,
          sourceLocation: basis.source.sourceLocation,
          periodLabel: `${basis.reference.sourcePeriod.start.slice(0, 10)} ~ ${basis.reference.sourcePeriod.end.slice(0, 10)} (종료일 미포함)`,
          roleId: basis.selection.roleId,
          reason: basis.selection.reason,
          employerBurden: 'unknown' as const,
        },
      }
    : {}
}
const processingUnavailable = (error: unknown) =>
  error instanceof PlatformError &&
  ['FORBIDDEN', 'VALIDATION_BLOCKED', 'EVIDENCE_ACCESS_REVOKED', 'VALIDATION_REQUIRED'].includes(
    error.code,
  )
export async function readDecisionModelCostOrigins(
  tx: EnterpriseReadPorts,
  fixed: StoredDecisionWorkflowEvaluation,
  projector: DecisionModelCostProjector,
): Promise<readonly DecisionModelCostOrigin[]> {
  const result: DecisionModelCostOrigin[] = []
  for (const ref of fixed.document.result.inputManifest.tcaInputs) {
    const tca = await tx.tcaEvaluations.getById(fixed, ref.runId)
    if (!tca) throw new PlatformError('INTEGRITY_VIOLATION')
    const ledger = await tx.costLedgers.getLedgerRevision(
      fixed,
      tca.document.inputManifest.ledgerRevisionId,
    )
    if (!ledger) throw new PlatformError('INTEGRITY_VIOLATION')
    const line = ledger.lines.find((value) => value.sourceDecisionModel !== undefined)
    if (!line) continue
    const source = line.sourceDecisionModel!
    if (source.alternativeRevisionId !== ref.alternativeRevisionId || !tx.analysisModels)
      throw new PlatformError('INTEGRITY_VIOLATION')
    const model = await tx.analysisModels.getByManifestHash(fixed, source.model.sourceManifestHash)
    if (!model || model.id !== source.model.id || model.payloadHash !== source.model.hash)
      throw new PlatformError('INTEGRITY_VIOLATION')
    const projection = await projector.project(
      model,
      {
        recognitionBasis: 'period_cost',
        fixedCostClassifications: source.fixedCostClassification
          ? [
              {
                alternativeRevisionId: source.alternativeRevisionId,
                ...source.fixedCostClassification,
              },
            ]
          : [],
      },
      source.analysisEngineArtifactHash,
    )
    const alternative = projection.alternatives.find(
      (value) => value.alternativeRevisionId === source.alternativeRevisionId,
    )
    if (!alternative || alternative.projectionHash !== source.projectionHash)
      throw new PlatformError('INTEGRITY_VIOLATION')
    result.push({
      alternativeRevisionId: ref.alternativeRevisionId,
      sourceEvaluationRunId: source.sourceEvaluation.id,
      modelSourceManifestHash: source.model.sourceManifestHash,
      purpose: source.purpose,
      unclassifiedFixedCost: amount(alternative.unclassifiedFixedCost),
      missingFields: alternative.missingFields,
      ...laborReference(model, ref.alternativeRevisionId),
    })
  }
  return result
}
/** 임의 금액·분류 입력 없이 고정 모델의 다음 비교를 검토합니다. */
export class ReadDecisionModelCostPreview {
  constructor(
    private readonly deps: {
      readonly unitOfWork: EnterpriseUnitOfWork
      readonly decisions: EnterpriseDecisions
      readonly writer: Pick<MaterializeDecisionModelCosts, 'preview'>
      readonly hydrator: Pick<HydrateDecisionSensitivity, 'requireFixedAccess'>
      readonly projector: DecisionModelCostProjector
      readonly capabilities: EnterpriseCapabilities
      readonly canCreateScenario: boolean
    },
  ) {}
  async execute(
    context: RequestContext,
    input: { scope: EnterpriseScope; caseId: string; evaluationRunId: string },
    clock: Clock,
  ): Promise<DecisionModelCostPreview> {
    const prepared = await this.deps.unitOfWork.readSnapshot(async (tx) => {
      const fixed = await this.deps.decisions.readWorkflowEvaluationInSnapshot(
        context,
        input,
        clock,
        tx,
      )
      const applied = await readDecisionModelCostOrigins(tx, fixed, this.deps.projector)
      const base = {
        format: 'ai-cost-dashboard/decision-model-cost-preview' as const,
        context: { ...input.scope, caseId: input.caseId, evaluationRunId: input.evaluationRunId },
        applied,
      }
      const model = await tx.analysisModels?.getByEvaluation(input.scope, input.evaluationRunId)
      if (!model)
        return {
          fixedModel: null,
          response: {
            ...base,
            model: null,
            startAvailable: false,
            reasonCodes: ['MODEL_NOT_FIXED'],
          },
        }
      const projection = await this.deps.writer.preview(
        context,
        {
          ...input,
          modelSourceManifestHash: model.sourceManifestHash,
          projectionSelection: { recognitionBasis: 'period_cost', fixedCostClassifications: [] },
        },
        tx,
      )
      const reasons: string[] = []
      const manifest = fixed.document.result.inputManifest
      if (manifest.comparisonScope.costBasis !== 'period_cost')
        reasons.push('MODEL_PERIOD_COST_ONLY')
      const baselineRefs = manifest.tcaInputs.filter(
        (ref) => ref.alternativeRevisionId === manifest.caseInput.baselineAlternativeRevisionId,
      )
      let baselineCount = 0
      for (const ref of baselineRefs) {
        const boundary = await tx.costLedgers.getBoundaryRevision(
          input.scope,
          ref.boundaryRevisionId,
        )
        if (!boundary || boundary.payloadHash !== ref.boundaryHash)
          throw new PlatformError('INTEGRITY_VIOLATION')
        if (boundary.recognitionBasis === 'period_cost') baselineCount++
      }
      if (baselineCount !== 1) reasons.push('BASELINE_TCA_UNAVAILABLE')
      if (input.scope.dataMode !== 'demo') reasons.push('AUTOMATIC_DEMO_ONLY')
      if (
        !this.deps.capabilities.tca ||
        !this.deps.capabilities.decision_evaluations ||
        !this.deps.canCreateScenario
      )
        reasons.push('WRITER_DISABLED')
      const identity = await tx.cases.getById(input.scope, input.caseId)
      if (
        !identity ||
        identity.archivedAt !== null ||
        identity.currentRevisionId !== fixed.caseRevisionId
      )
        reasons.push('CASE_HEAD_CHANGED')
      try {
        await tx.currentAccess.requireReadAccess({
          actor: context.actor,
          organizationId: input.scope.organizationId,
          action: 'enterprise.write',
        })
        await this.deps.hydrator.requireFixedAccess(context, model, tx, 'process')
        await this.deps.decisions.readWorkflowEvaluationInSnapshot(
          context,
          input,
          clock,
          tx,
          'process',
        )
      } catch (error) {
        if (!processingUnavailable(error)) throw error
        reasons.push('CURRENT_PROCESS_PERMISSION_REQUIRED')
      }
      const alternatives = projection.alternatives.map((value) => ({
        alternativeRevisionId: value.alternativeRevisionId,
        isBaseline: value.alternativeRevisionId === model.policy.baselineAlternativeId,
        cost: enterpriseCostToDto(value.total),
        unclassifiedFixedCost: amount(value.unclassifiedFixedCost),
        missingFields: value.missingFields,
        eligible: value.eligibleForMaterialization,
        ...laborReference(model, value.alternativeRevisionId),
        ...(value.roleLaborRows
          ? {
              roleLaborRows: value.roleLaborRows.map((row) => ({
                ...row,
                cost: enterpriseCostToDto(row.cost),
              })),
            }
          : {}),
      }))
      if (!alternatives.some((value) => !value.isBaseline && value.eligible))
        reasons.push('CANDIDATE_COST_UNAVAILABLE')
      return {
        fixedModel: model,
        response: {
          ...base,
          startAvailable: reasons.length === 0,
          reasonCodes: reasons,
          model: {
            caseRevisionId: fixed.caseRevisionId,
            sourceManifestHash: model.sourceManifestHash,
            projectionHash: projection.projectionHash,
            alternatives,
          },
        },
      }
    })
    let response: DecisionModelCostPreview = prepared.response
    // 계산한 고정 입력을 유지하고 응답 전에 새 snapshot에서 모든 원천의 현재 권리를 확인합니다.
    await this.deps.unitOfWork.readSnapshot(async (tx) => {
      const fixed = await this.deps.decisions.readWorkflowEvaluationInSnapshot(
        context,
        input,
        clock,
        tx,
      )
      const model = prepared.fixedModel
      if (!model) return
      const current = await tx.analysisModels?.getByManifestHash(
        input.scope,
        model.sourceManifestHash,
      )
      if (!current || current.id !== model.id || current.payloadHash !== model.payloadHash)
        throw new PlatformError('INTEGRITY_VIOLATION')
      await this.deps.hydrator.requireFixedAccess(context, current, tx, 'read')
      const identity = await tx.cases.getById(input.scope, input.caseId)
      const reasons = [...response.reasonCodes]
      if (
        !identity ||
        identity.archivedAt !== null ||
        identity.currentRevisionId !== fixed.caseRevisionId
      )
        reasons.push('CASE_HEAD_CHANGED')
      try {
        await tx.currentAccess.requireReadAccess({
          actor: context.actor,
          organizationId: input.scope.organizationId,
          action: 'enterprise.write',
        })
        await this.deps.hydrator.requireFixedAccess(context, current, tx, 'process')
        await this.deps.decisions.readWorkflowEvaluationInSnapshot(
          context,
          input,
          clock,
          tx,
          'process',
        )
      } catch (error) {
        if (!processingUnavailable(error)) throw error
        reasons.push('CURRENT_PROCESS_PERMISSION_REQUIRED')
      }
      const reasonCodes = [...new Set(reasons)]
      response = { ...response, reasonCodes, startAvailable: reasonCodes.length === 0 }
    })
    return response
  }
}
