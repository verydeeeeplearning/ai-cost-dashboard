import type { HydrateDecisionSensitivity } from './hydrate-decision-sensitivity'
import type { HydrateDecisionMultiAxisSensitivity } from './hydrate-decision-multi-axis-sensitivity'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import type {
  DecisionAnalysisFixedInput,
  LegacyDecisionAnalysisFixedInput,
} from '@/domain/enterprise/analysis-job'
import { DECISION_COST_DRIVER_POLICY } from '@/domain/enterprise/decision-cost-drivers'
import type {
  DecisionAnalysisInputResolver,
  DecisionAnalysisJobExecutor,
  EnqueueDecisionAnalysisJobInput,
  LegacyEnqueueDecisionAnalysisJobInput,
} from '../ports/decision-analysis-executor'
import type { EnterpriseReadPorts } from '../ports/enterprise-unit-of-work'
import type { EnterpriseDecisions } from './decisions'
import type { HydrateDecisionCostGraphs } from './hydrate-decision-cost-graphs'
import { DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH } from '../decision-analysis-engine-artifact'
import { DECISION_COST_GRAPH_ENGINE } from '../decision-cost-graphs'
import type { ResolveSupplyChainAnalysisJob } from './resolve-supply-chain-analysis-job'

/** 고정 평가에서 조립한 입력만 분석 작업으로 넘깁니다. */
export class ResolveDecisionAnalysisJob
  implements DecisionAnalysisInputResolver, DecisionAnalysisJobExecutor
{
  constructor(
    private readonly deps: {
      readonly decisions: EnterpriseDecisions
      readonly costGraphs: HydrateDecisionCostGraphs
      readonly sensitivity?: HydrateDecisionSensitivity
      readonly multiAxis?: HydrateDecisionMultiAxisSensitivity
      readonly supplyChain?: ResolveSupplyChainAnalysisJob
    },
  ) {}
  private selection(
    input: LegacyEnqueueDecisionAnalysisJobInput | LegacyDecisionAnalysisFixedInput,
  ) {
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
    if (input.analysisKind === 'supply_chain_comparison') {
      if (!this.deps.supplyChain) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
      return this.deps.supplyChain.prepare(context, input)
    }
    if (input.analysisKind === 'sensitivity') {
      if (input.parameters.axis !== 'monthly_demand') {
        if (!this.deps.multiAxis)
          throw new PlatformError('VALIDATION_REQUIRED', 'FIXED_AXIS_POLICY_REQUIRED')
        return this.deps.multiAxis.prepare(context, input)
      }
      if (input.axisPolicyPin || input.parameters.scenarioIds)
        throw new PlatformError('MALFORMED_REQUEST')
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
    if (input.analysisKind === 'supply_chain_comparison') {
      if (!this.deps.supplyChain) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
      return this.deps.supplyChain.requireAccess(context, input, tx, purpose)
    }
    if (input.analysisKind === 'sensitivity') {
      if (input.engineVersion === 'decision-multi-axis-sensitivity/1') {
        if (!this.deps.multiAxis) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
        await this.deps.multiAxis.requireAccess(context, input, tx, purpose)
        return
      }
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
    // G02의 조건부 기준 모델은 workflow/TCA 밖 공개·운영 원천도 소비합니다.
    // 읽기·처리는 별도 목적이며 보고 허용을 대신 요구하지 않습니다.
    if (tx.analysisModels) {
      for (const evaluationRunId of [input.evaluationRunId, input.comparisonEvaluationRunId].filter(
        (id): id is string => id !== null,
      )) {
        const model = await tx.analysisModels.getByEvaluation(selection.scope, evaluationRunId)
        if (!model) continue
        if (!this.deps.sensitivity) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
        await this.deps.sensitivity.requireFixedAccess(context, model, tx, purpose)
      }
    }
  }
  async execute(context: RequestContext, input: DecisionAnalysisFixedInput) {
    if (input.analysisKind === 'supply_chain_comparison') {
      if (!this.deps.supplyChain) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
      return this.deps.supplyChain.execute(context, input)
    }
    if (
      input.analysisKind === 'sensitivity' &&
      input.engineVersion === 'decision-multi-axis-sensitivity/1'
    ) {
      if (!this.deps.multiAxis) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
      return this.deps.multiAxis.execute(context, input)
    }
    if (input.analysisKind === 'sensitivity') {
      if (
        !this.deps.sensitivity ||
        input.engineArtifactHash !== DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH ||
        input.engineVersion !== 'decision-sensitivity-search/1' ||
        ![
          'decision-analysis-model/1',
          'decision-analysis-model/2',
          'decision-analysis-model/3',
        ].includes(input.policyVersion)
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
