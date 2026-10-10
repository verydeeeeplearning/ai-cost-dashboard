import type { HydrateDecisionSensitivity } from './hydrate-decision-sensitivity'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import type { DecisionAnalysisFixedInput } from '@/domain/enterprise/analysis-job'
import { DECISION_COST_DRIVER_POLICY } from '@/domain/enterprise/decision-cost-drivers'
import type {
  DecisionAnalysisInputResolver,
  DecisionAnalysisJobExecutor,
  EnqueueDecisionAnalysisJobInput,
} from '../ports/decision-analysis-executor'
import type { EnterpriseReadPorts } from '../ports/enterprise-unit-of-work'
import type { EnterpriseDecisions } from './decisions'
import type { HydrateDecisionCostGraphs } from './hydrate-decision-cost-graphs'
import { DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH } from '../decision-analysis-engine-artifact'
import { DECISION_COST_GRAPH_ENGINE } from '../decision-cost-graphs'

/** 고정 평가에서 조립한 입력만 분석 작업으로 넘깁니다. */
export class ResolveDecisionAnalysisJob
  implements DecisionAnalysisInputResolver, DecisionAnalysisJobExecutor
{
  constructor(
    private readonly deps: {
      readonly decisions: EnterpriseDecisions
      readonly costGraphs: HydrateDecisionCostGraphs
      readonly sensitivity?: HydrateDecisionSensitivity
    },
  ) {}
  private selection(input: EnqueueDecisionAnalysisJobInput | DecisionAnalysisFixedInput) {
    return {
      scope:
        'scope' in input
          ? input.scope
          : { organizationId: input.organizationId, dataMode: input.dataMode },
      caseId: input.caseId,
      evaluationRunId: input.evaluationRunId,
      ...(input.comparisonEvaluationRunId
        ? { comparisonEvaluationRunId: input.comparisonEvaluationRunId }
        : {}),
    }
  }
  async prepare(
    context: RequestContext,
    input: EnqueueDecisionAnalysisJobInput,
  ): Promise<DecisionAnalysisFixedInput> {
    if (input.analysisKind === 'sensitivity') {
      if (!this.deps.sensitivity || input.comparisonEvaluationRunId)
        throw new PlatformError('VALIDATION_REQUIRED', 'FIXED_SENSITIVITY_MODEL_REQUIRED')
      const fixed = await this.deps.sensitivity.readFixed(
        context,
        { scope: input.scope, caseId: input.caseId, evaluationRunId: input.evaluationRunId },
        'process',
      )
      if (!fixed) throw new PlatformError('VALIDATION_REQUIRED', 'FIXED_SENSITIVITY_MODEL_REQUIRED')
      this.deps.sensitivity.validateParameters(input.parameters)
      if (
        fixed.selection.caseRevisionId !== input.expectedCaseRevisionId ||
        fixed.evaluationFingerprint !== input.evaluationFingerprint
      )
        throw new PlatformError('FINGERPRINT_CHANGED')
      return {
        ...input.scope,
        caseId: input.caseId,
        caseRevisionId: fixed.selection.caseRevisionId,
        evaluationRunId: input.evaluationRunId,
        evaluationFingerprint: fixed.evaluationFingerprint,
        comparisonEvaluationRunId: null,
        comparisonEvaluationFingerprint: null,
        sourceManifestHash: fixed.sourceManifestHash,
        engineArtifactHash: DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH,
        engineVersion: 'decision-sensitivity-search/1',
        policyVersion: fixed.modelPolicy,
        analysisKind: 'sensitivity',
        parameters: input.parameters,
      }
    }
    if (
      input.parameters.axis !== 'none' ||
      input.parameters.values.length ||
      input.parameters.searchResolution !== null
    )
      throw new PlatformError('MALFORMED_REQUEST')
    const selection = this.selection(input)
    const clock = { now: () => context.now.toISOString() }
    const primary = await this.deps.decisions.readWorkflowEvaluation(context, selection, clock)
    if (
      primary.caseRevisionId !== input.expectedCaseRevisionId ||
      primary.document.fingerprint !== input.evaluationFingerprint
    )
      throw new PlatformError('FINGERPRINT_CHANGED')
    const comparison = input.comparisonEvaluationRunId
      ? await this.deps.decisions.readWorkflowEvaluation(
          context,
          { ...selection, evaluationRunId: input.comparisonEvaluationRunId },
          clock,
        )
      : null
    const hydration = await this.deps.costGraphs.execute(context, selection)
    return {
      ...input.scope,
      caseId: input.caseId,
      caseRevisionId: primary.caseRevisionId,
      evaluationRunId: primary.id,
      evaluationFingerprint: primary.document.fingerprint,
      comparisonEvaluationRunId: comparison?.id ?? null,
      comparisonEvaluationFingerprint: comparison?.document.fingerprint ?? null,
      sourceManifestHash: hydration.inputManifestHash,
      engineArtifactHash: DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH,
      engineVersion: DECISION_COST_GRAPH_ENGINE,
      policyVersion: DECISION_COST_DRIVER_POLICY,
      analysisKind: 'cost_graphs',
      parameters: { axis: 'none', values: [], searchResolution: null },
    }
  }
  async requireAccess(
    context: RequestContext,
    input: DecisionAnalysisFixedInput,
    tx: EnterpriseReadPorts,
    purpose: 'read' | 'process',
  ) {
    if (input.analysisKind === 'sensitivity') {
      if (!this.deps.sensitivity) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
      const fixed = await this.deps.sensitivity.requireAccess(context, input, tx, purpose)
      if (input.policyVersion !== fixed.modelPolicy) throw new PlatformError('INTEGRITY_VIOLATION')
      return
    }
    const selection = this.selection(input)
    const clock = { now: () => context.now.toISOString() }
    const primary = await this.deps.decisions.readWorkflowEvaluationInSnapshot(
      context,
      selection,
      clock,
      tx,
      purpose,
    )
    if (
      primary.caseRevisionId !== input.caseRevisionId ||
      primary.document.fingerprint !== input.evaluationFingerprint
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    if (input.comparisonEvaluationRunId) {
      const comparison = await this.deps.decisions.readWorkflowEvaluationInSnapshot(
        context,
        { ...selection, evaluationRunId: input.comparisonEvaluationRunId },
        clock,
        tx,
        purpose,
      )
      if (comparison.document.fingerprint !== input.comparisonEvaluationFingerprint)
        throw new PlatformError('INTEGRITY_VIOLATION')
    }
  }
  async execute(context: RequestContext, input: DecisionAnalysisFixedInput) {
    if (input.analysisKind === 'sensitivity') {
      if (
        !this.deps.sensitivity ||
        input.engineArtifactHash !== DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH ||
        input.engineVersion !== 'decision-sensitivity-search/1' ||
        !['decision-analysis-model/1', 'decision-analysis-model/2'].includes(input.policyVersion)
      )
        throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
      const hydrated = await this.deps.sensitivity.execute(context, {
        scope: { organizationId: input.organizationId, dataMode: input.dataMode },
        caseId: input.caseId,
        evaluationRunId: input.evaluationRunId,
        parameters: input.parameters,
        sourceManifestHash: input.sourceManifestHash,
      })
      if (hydrated.fixed.modelPolicy !== input.policyVersion)
        throw new PlatformError('INTEGRITY_VIOLATION')
      return { analysisKind: 'sensitivity' as const, document: hydrated.document }
    }
    if (
      input.analysisKind !== 'cost_graphs' ||
      input.engineArtifactHash !== DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH ||
      input.engineVersion !== DECISION_COST_GRAPH_ENGINE ||
      input.policyVersion !== DECISION_COST_DRIVER_POLICY
    )
      throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    const hydration = await this.deps.costGraphs.execute(context, this.selection(input))
    if (hydration.inputManifestHash !== input.sourceManifestHash)
      throw new PlatformError('FINGERPRINT_CHANGED')
    return { analysisKind: 'cost_graphs' as const, document: hydration.graphs }
  }
}
