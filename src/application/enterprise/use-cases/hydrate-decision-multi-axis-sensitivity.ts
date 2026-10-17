import { readFixedDecisionAxisComponents } from '../read-fixed-decision-axis-components'
import type { Hasher } from '@/application/ports/hasher'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import type { LegacyDecisionAnalysisFixedInput as DecisionAnalysisFixedInput } from '@/domain/enterprise/analysis-job'
import { DECISION_MULTI_AXIS_ENGINE_VERSION } from '@/domain/enterprise/decision-multi-axis-sensitivity'
import type { EnterpriseReadPorts, EnterpriseUnitOfWork } from '../ports/enterprise-unit-of-work'
import type { LegacyEnqueueDecisionAnalysisJobInput as EnqueueDecisionAnalysisJobInput } from '../ports/decision-analysis-executor'
import { DECISION_MULTI_AXIS_ENGINE_ARTIFACT_HASH } from '../decision-multi-axis-engine-artifact'
import type { ManageDecisionSensitivityAxes } from './manage-decision-sensitivity-axes'
import { evaluateDecisionMultiAxisSensitivity } from './evaluate-decision-multi-axis-sensitivity'

export class HydrateDecisionMultiAxisSensitivity {
  constructor(
    private readonly deps: {
      unitOfWork: EnterpriseUnitOfWork
      axes: ManageDecisionSensitivityAxes
      hasher: Hasher
      requestNow?: () => Date
      evaluateAtArtifact?: (
        artifactHash: string,
        ...args: Parameters<typeof evaluateDecisionMultiAxisSensitivity>
      ) => ReturnType<typeof evaluateDecisionMultiAxisSensitivity>
    },
  ) {}
  private fresh(c: RequestContext): RequestContext {
    return { actor: c.actor, requestId: c.requestId, now: this.deps.requestNow?.() ?? new Date() }
  }
  private async load(
    c: RequestContext,
    input: Pick<
      DecisionAnalysisFixedInput,
      | 'organizationId'
      | 'dataMode'
      | 'caseId'
      | 'caseRevisionId'
      | 'evaluationRunId'
      | 'evaluationFingerprint'
      | 'axisPolicyPin'
      | 'parameters'
    >,
    tx: EnterpriseReadPorts,
    purpose: 'read' | 'process',
    artifactHash = DECISION_MULTI_AXIS_ENGINE_ARTIFACT_HASH,
  ) {
    if (!this.deps.evaluateAtArtifact && artifactHash !== DECISION_MULTI_AXIS_ENGINE_ARTIFACT_HASH)
      throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    const pin = input.axisPolicyPin
    if (!pin) throw new PlatformError('VALIDATION_REQUIRED', 'FIXED_AXIS_POLICY_REQUIRED')
    const selection = {
      organizationId: input.organizationId,
      dataMode: input.dataMode,
      caseId: input.caseId,
      caseRevisionId: input.caseRevisionId,
      evaluationRunId: input.evaluationRunId,
      evaluationFingerprint: input.evaluationFingerprint,
      modelSourceManifestHash: pin.modelSourceManifestHash,
    }
    const fixed = await this.deps.axes.readModelInSnapshot(c, selection, tx, purpose)
    const policy = await this.deps.axes.readInSnapshot(c, selection, tx, purpose)
    if (
      !policy ||
      policy.evidenceRevisionId !== pin.evidenceRevisionId ||
      policy.payloadHash !== pin.payloadHash ||
      fixed.sourceManifestHash !== pin.modelSourceManifestHash
    )
      throw new PlatformError('FINGERPRINT_CHANGED')
    const components = await readFixedDecisionAxisComponents(fixed, policy, tx)
    const args: Parameters<typeof evaluateDecisionMultiAxisSensitivity> = [
      fixed,
      policy,
      components,
      input.parameters,
      this.deps.hasher,
    ]
    const document = this.deps.evaluateAtArtifact
      ? await this.deps.evaluateAtArtifact(artifactHash, ...args)
      : await evaluateDecisionMultiAxisSensitivity(...args)
    if (document.engineArtifactHash !== artifactHash) throw new PlatformError('INTEGRITY_VIOLATION')
    return { fixed, policy, components, document }
  }
  async prepare(
    c: RequestContext,
    input: EnqueueDecisionAnalysisJobInput,
  ): Promise<DecisionAnalysisFixedInput> {
    if (input.comparisonEvaluationRunId || input.analysisKind !== 'sensitivity')
      throw new PlatformError('MALFORMED_REQUEST')
    const fixed = {
      ...input.scope,
      caseId: input.caseId,
      caseRevisionId: input.expectedCaseRevisionId,
      evaluationRunId: input.evaluationRunId,
      evaluationFingerprint: input.evaluationFingerprint,
      axisPolicyPin: input.axisPolicyPin,
      parameters: input.parameters,
    }
    const first = await this.deps.unitOfWork.readSnapshot((tx) =>
      this.load(this.fresh(c), fixed, tx, 'process'),
    )
    const second = await this.deps.unitOfWork.readSnapshot((tx) =>
      this.load(this.fresh(c), fixed, tx, 'process'),
    )
    if (first.document.fingerprint !== second.document.fingerprint)
      throw new PlatformError('FINGERPRINT_CHANGED')
    return {
      ...fixed,
      comparisonEvaluationRunId: null,
      comparisonEvaluationFingerprint: null,
      sourceManifestHash: second.document.inputManifest.sourceManifestHash,
      engineArtifactHash: DECISION_MULTI_AXIS_ENGINE_ARTIFACT_HASH,
      engineVersion: DECISION_MULTI_AXIS_ENGINE_VERSION,
      policyVersion: second.policy.document.policyKey,
      analysisKind: 'sensitivity',
    }
  }
  async requireAccess(
    c: RequestContext,
    input: DecisionAnalysisFixedInput,
    tx: EnterpriseReadPorts,
    purpose: 'read' | 'process',
  ) {
    if (input.engineVersion !== DECISION_MULTI_AXIS_ENGINE_VERSION)
      throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    const loaded = await this.load(c, input, tx, purpose, input.engineArtifactHash)
    if (
      loaded.document.inputManifest.sourceManifestHash !== input.sourceManifestHash ||
      loaded.policy.document.policyKey !== input.policyVersion
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    return loaded
  }
  async execute(c: RequestContext, input: DecisionAnalysisFixedInput) {
    const first = await this.deps.unitOfWork.readSnapshot((tx) =>
      this.requireAccess(this.fresh(c), input, tx, 'process'),
    )
    const final = await this.deps.unitOfWork.readSnapshot((tx) =>
      this.requireAccess(this.fresh(c), input, tx, 'process'),
    )
    if (first.document.fingerprint !== final.document.fingerprint)
      throw new PlatformError('FINGERPRINT_CHANGED')
    return { analysisKind: 'sensitivity' as const, document: first.document }
  }
}
